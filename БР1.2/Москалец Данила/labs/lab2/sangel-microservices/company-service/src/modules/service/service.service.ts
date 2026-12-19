import { EntityManager, In, SelectQueryBuilder } from 'typeorm';
import { Service } from '../../entities/service.entity';
import { ServiceCategory } from '../../entities/service-category.entity';
import { Company } from '../../entities/company.entity';
import { Category } from '../../entities/category.entity';
import { AppDataSource } from '../../config/database';
import { CreateServiceDto, UpdateServiceDto, CompanyServicesQuery, ServiceListQuery } from './service.dto';
import { queueServiceCreated } from '../../events/company.publisher';
import { getRatings } from '../../utils/services-client';

const activeDiscount = 'discount.start_at <= NOW() AND discount.end_at >= NOW()';

export class ServiceService {
  private serviceRepository = AppDataSource.getRepository(Service);

  private catalogQuery() {
    return this.serviceRepository.createQueryBuilder('service')
      .leftJoinAndSelect('service.company', 'company')
      .leftJoinAndSelect('service.service_categories', 'service_categories')
      .leftJoinAndSelect('service_categories.category', 'category')
      .leftJoinAndSelect('service.discount', 'discount')
      .where('service.is_published');
  }

  private filterCategory(query: SelectQueryBuilder<Service>, categoryId?: number) {
    if (categoryId !== undefined) {
      query.andWhere(
        'EXISTS (SELECT 1 FROM service_categories sc JOIN categories c ON c.id = sc.category_id ' +
        'WHERE sc.service_id = service.id AND c.id = :categoryId AND c.is_published)',
        { categoryId },
      );
    }
  }

  private async list(
    query: SelectQueryBuilder<Service>,
    { page, page_size, sort_by, sort_order }: ServiceListQuery | CompanyServicesQuery,
  ): Promise<[Service[], number]> {
    const direction = sort_order === 'asc' ? 'ASC' : 'DESC';
    switch (sort_by) {
      case 'price':
      case 'base_price':
        query.orderBy('service.base_price', direction);
        break;
      case 'final_price':
        query.addSelect(
          `CASE WHEN ${activeDiscount}
            THEN ROUND(service.base_price * (100 - discount.percentage) / 100, 2)
            ELSE service.base_price END`, 'final_price',
        ).orderBy('final_price', direction);
        break;
      case 'rating': {
        const ratings = await getRatings('services');
        const values = Object.fromEntries([...ratings].map(([id, rating]) => [id, rating.avg_rating]));
        query.addSelect('(CAST(:ratings AS jsonb) ->> CAST(service.id AS text))::numeric', 'service_rating')
          .setParameter('ratings', JSON.stringify(values))
          .orderBy('service_rating', direction, 'NULLS LAST');
        break;
      }
      case 'name':
        query.orderBy('service.name', direction);
        break;
      default:
        query.orderBy('service.created_at', direction);
    }

    return query.addOrderBy('service.id', direction).skip((page - 1) * page_size).take(page_size).getManyAndCount();
  }

  async findById(id: number, publicOnly = false): Promise<Service> {
    const service = await this.serviceRepository.findOne({
      where: { id, ...(publicOnly ? { is_published: true } : {}) },
      relations: ['company', 'service_categories', 'service_categories.category', 'discount'],
    });
    if (!service) throw new Error('Service not found');
    return service;
  }

  async isOwner(serviceId: number, userId: number): Promise<boolean> {
    const service = await this.serviceRepository.findOne({
      where: { id: serviceId },
      relations: ['company'],
    });
    if (!service) throw new Error('Service not found');
    return service.company.user_id === userId;
  }

  async create(companyId: number, dto: CreateServiceDto): Promise<Service> {
    const id = await AppDataSource.transaction(async (manager) => {
      const service = await manager.save(Service, {
        company_id: companyId,
        name: dto.name,
        description: dto.description ?? null,
        base_price: dto.price,
        is_published: dto.is_published ?? true,
      });
      await this.replaceCategories(manager, service.id, dto.category_ids);
      await queueServiceCreated(manager, service);
      return service.id;
    });
    return this.findById(id);
  }

  async update(id: number, dto: UpdateServiceDto): Promise<Service> {
    await AppDataSource.transaction(async (manager) => {
      const service = await manager.findOne(Service, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!service) throw new Error('Service not found');

      if (dto.name !== undefined) service.name = dto.name;
      if (dto.description !== undefined) service.description = dto.description;
      if (dto.price !== undefined) service.base_price = dto.price;
      if (dto.is_published !== undefined) service.is_published = dto.is_published;

      await manager.save(service);
      if (dto.category_ids !== undefined) await this.replaceCategories(manager, id, dto.category_ids);
    });
    return this.findById(id);
  }

  async delete(id: number): Promise<void> {
    const result = await this.serviceRepository.delete(id);
    if (!result.affected) throw new Error('Service not found');
  }

  private async replaceCategories(manager: EntityManager, serviceId: number, categoryIds: number[]): Promise<void> {
    const ids = [...new Set(categoryIds)];
    if (ids.length && await manager.countBy(Category, { id: In(ids) }) !== ids.length) {
      throw new Error('One or more categories not found');
    }

    await manager.delete(ServiceCategory, { service_id: serviceId });
    if (ids.length) {
      await manager.insert(ServiceCategory, ids.map((category_id) => ({ service_id: serviceId, category_id })));
    }
  }

  async getCatalog(query: ServiceListQuery): Promise<[Service[], number]> {
    const { search, company_id, category_id, price_min, price_max, with_discount } = query;
    const services = this.catalogQuery();
    if (search) {
      services.andWhere('(service.name ILIKE :search OR service.description ILIKE :search)', { search: `%${search}%` });
    }
    if (company_id) services.andWhere('service.company_id = :companyId', { companyId: company_id });
    this.filterCategory(services, category_id);
    if (price_min !== undefined) services.andWhere('service.base_price >= :priceMin', { priceMin: price_min });
    if (price_max !== undefined) services.andWhere('service.base_price <= :priceMax', { priceMax: price_max });
    if (with_discount) services.andWhere(activeDiscount);

    return this.list(services, query);
  }

  async getCompanyServicesPublic(companyId: number, query: CompanyServicesQuery): Promise<[Service[], number]> {
    if (!await AppDataSource.getRepository(Company).existsBy({ id: companyId })) {
      throw new Error('Company not found');
    }
    const services = this.catalogQuery().andWhere('service.company_id = :companyId', { companyId });
    this.filterCategory(services, query.category_id);
    return this.list(services, query);
  }
}
