import { FindOptionsWhere } from 'typeorm';
import { Request, RequestStatus } from '../../entities/request.entity';
import { AppDataSource } from '../../config/database';
import { CreateRequestDto, UpdateRequestStatusDto, RequestListQuery } from './request.dto';
import { queueRequestCreated, queueRequestStatusChanged } from '../../events/order.publisher';
import { getCompanyInfo, getServiceInfo } from '../../utils/services-client';

export class RequestService {
  private requestRepository = AppDataSource.getRepository(Request);

  async findById(id: number): Promise<Request> {
    const request = await this.requestRepository.findOneBy({ id });
    if (!request) throw new Error('Request not found');
    return request;
  }

  async list(query: RequestListQuery, filters: FindOptionsWhere<Request> = {}): Promise<[Request[], number]> {
    const { page, page_size, status, sort_by, sort_order } = query;
    return this.requestRepository.findAndCount({
      where: { ...filters, ...(status ? { status: status as RequestStatus } : {}) },
      skip: (page - 1) * page_size,
      take: page_size,
      order: { [sort_by]: sort_order, id: sort_order },
    });
  }

  async canManage(request: Request, userId: number, isAdmin: boolean): Promise<boolean> {
    if (isAdmin) return true;
    const companyId = request.company_id ?? (await getServiceInfo(request.service_id))?.company_id;
    if (!companyId) return false;
    return (await getCompanyInfo(companyId))?.owner_id === userId;
  }

  async create(userId: number, serviceId: number, dto: CreateRequestDto): Promise<Request> {
    const service = await getServiceInfo(serviceId);
    if (!service?.is_published) throw new Error('Service not found');
    if (service.owner_id === userId) throw new Error('Cannot create request for your own service');

    return AppDataSource.transaction(async (manager) => {
      // Serialize new pending requests from the same user for this service.
      await manager.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [userId, serviceId]);
      if (await manager.existsBy(Request, { user_id: userId, service_id: serviceId, status: RequestStatus.PENDING })) {
        throw new Error('You already have a pending request for this service');
      }

      const request = await manager.save(Request, {
        user_id: userId,
        service_id: serviceId,
        company_id: service.company_id,
        description: dto.description ?? null,
        status: RequestStatus.PENDING,
      });
      await queueRequestCreated(manager, request);
      return request;
    });
  }

  async updateStatus(requestId: number, userId: number, dto: UpdateRequestStatusDto, isAdmin: boolean): Promise<Request> {
    const request = await this.findById(requestId);
    if (!await this.canManage(request, userId, isAdmin)) throw new Error('Forbidden');

    const status = dto.status as RequestStatus;
    if (!request.canChangeTo(status, true)) {
      throw new Error(`Cannot change status from ${request.status} to ${status}`);
    }

    return this.changeStatus(request, status, userId, dto.reply);
  }

  async cancel(requestId: number, userId: number): Promise<Request> {
    const request = await this.findById(requestId);
    if (request.user_id !== userId) throw new Error('Forbidden');
    if (!request.canChangeTo(RequestStatus.CANCELLED, false)) {
      throw new Error(`Cannot cancel request in ${request.status} status`);
    }

    return this.changeStatus(request, RequestStatus.CANCELLED, userId);
  }

  private async changeStatus(request: Request, status: RequestStatus, userId: number, reply?: string | null): Promise<Request> {
    await AppDataSource.transaction(async (manager) => {
      const result = await manager.update(
        Request,
        { id: request.id, status: request.status },
        { status, ...(reply !== undefined ? { reply } : {}) },
      );
      if (!result.affected) throw new Error('Request status was already changed');
      await queueRequestStatusChanged(manager, request.id, request.status, status, userId);
    });
    return this.findById(request.id);
  }

  async hasAcceptedRequest(userId: number, serviceId: number): Promise<boolean> {
    return this.requestRepository.existsBy({
      user_id: userId,
      service_id: serviceId,
      status: RequestStatus.ACCEPTED,
    });
  }
}
