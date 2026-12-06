import { Response, NextFunction } from 'express';
import { RequestService } from './request.service';
import { successResponse, errorResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import { buildPaginatedResponse } from '../../common/pagination';
import { RequestListQuerySchema } from './request.dto';
import { parseIdParam } from '../../utils/parse-id-param';
import { Request } from '../../entities/request.entity';
import { getCompanyInfo, getServiceInfo, getUserInfo } from '../../utils/services-client';

export class RequestController {
  private requestService: RequestService;

  constructor() {
    this.requestService = new RequestService();
  }

  getMyRequests = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const validated = RequestListQuerySchema.parse({ query: req.query });
      
      const [requests, total] = await this.requestService.list(validated.query, { user_id: userId });
      
      const enriched = await this.enrichRequests(requests);
      res.status(200).json(successResponse(
        buildPaginatedResponse(enriched, total, {
          page: validated.query.page,
          page_size: validated.query.page_size,
        })
      ));
    } catch (error) {
      next(error);
    }
  };

  getCompanyRequests = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const companyId = parseIdParam(req.params.company_id, 'company_id');
      const userId = req.user?.userId!;
      const isAdmin = req.user?.role === 'ADMIN';
      
      const company = await getCompanyInfo(companyId);
      if (!company) throw new Error('Company not found');

      if (company.owner_id !== userId && !isAdmin) {
        return res.status(403).json(errorResponse(403, 'Forbidden'));
      }
      
      const validated = RequestListQuerySchema.parse({ query: req.query });
      
      const [requests, total] = await this.requestService.list(validated.query, { company_id: companyId });
      
      const enriched = await this.enrichRequests(requests);
      res.status(200).json(successResponse(
        buildPaginatedResponse(enriched, total, {
          page: validated.query.page,
          page_size: validated.query.page_size,
        })
      ));
    } catch (error: any) {
      if (error.message === 'Company not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  createRequest = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      
      const request = await this.requestService.create(userId, serviceId, req.body);
      const enriched = (await this.enrichRequests([request]))[0];
      res.status(201).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Service not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Cannot create request for your own service') {
        res.status(403).json(errorResponse(403, error.message));
      } else if (error.message === 'You already have a pending request for this service') {
        res.status(409).json(errorResponse(409, error.message));
      } else {
        next(error);
      }
    }
  };

  getRequest = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requestId = parseIdParam(req.params.request_id, 'request_id');
      const userId = req.user?.userId!;
      const isAdmin = req.user?.role === 'ADMIN';
      
      const request = await this.requestService.findById(requestId);
      
      if (request.user_id !== userId && !await this.requestService.canManage(request, userId, isAdmin)) {
        return res.status(403).json(errorResponse(403, 'Forbidden'));
      }
      
      const enriched = (await this.enrichRequests([request]))[0];
      res.status(200).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Request not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  updateStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requestId = parseIdParam(req.params.request_id, 'request_id');
      const userId = req.user?.userId!;
      const isAdmin = req.user?.role === 'ADMIN';
      
      const request = await this.requestService.updateStatus(requestId, userId, req.body, isAdmin);
      const enriched = (await this.enrichRequests([request]))[0];
      res.status(200).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Request not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Forbidden') {
        res.status(403).json(errorResponse(403, error.message));
      } else if (error.message === 'Request status was already changed') {
        res.status(409).json(errorResponse(409, error.message));
      } else if (error.message?.startsWith('Cannot change status')) {
        res.status(400).json(errorResponse(400, error.message));
      } else {
        next(error);
      }
    }
  };

  cancelRequest = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const requestId = parseIdParam(req.params.request_id, 'request_id');
      const userId = req.user?.userId!;
      
      const request = await this.requestService.cancel(requestId, userId);
      const enriched = (await this.enrichRequests([request]))[0];
      res.status(200).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Request not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Forbidden') {
        res.status(403).json(errorResponse(403, error.message));
      } else if (error.message === 'Request status was already changed') {
        res.status(409).json(errorResponse(409, error.message));
      } else if (error.message?.startsWith('Cannot cancel')) {
        res.status(400).json(errorResponse(400, error.message));
      } else {
        next(error);
      }
    }
  };

  async enrichRequests(requests: Request[]) {
    return Promise.all(requests.map(async (request) => {
      const [service, user] = await Promise.all([
        getServiceInfo(request.service_id).catch(() => null),
        getUserInfo(request.user_id).catch(() => null),
      ]);
      return {
        id: request.id,
        service: service ? {
          id: service.id,
          name: service.name,
          company: { id: service.company_id, title: service.company_title },
        } : null,
        user: user ? {
          id: user.id,
          first_name: user.first_name,
          last_name: user.last_name,
        } : { id: request.user_id, first_name: '', last_name: '' },
        status: request.status,
        description: request.description,
        reply: request.reply,
        created_at: request.created_at,
        updated_at: request.updated_at,
      };
    }));
  }
}
