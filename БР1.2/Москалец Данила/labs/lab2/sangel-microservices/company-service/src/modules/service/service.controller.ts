import { Request, Response, NextFunction } from 'express';
import { ServiceService } from './service.service';
import { DiscountService } from '../discount/discount.service';
import { successResponse, errorResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import { buildPaginatedResponse } from '../../common/pagination';
import { Service } from '../../entities/service.entity';
import { emptyRating, getRatings, Rating } from '../../utils/services-client';
import { CompanyService } from '../company/company.service';
import { CompanyServicesQuerySchema, ServiceListQuerySchema } from './service.dto';
import { parseIdParam } from '../../utils/parse-id-param';

export class ServiceController {
  private serviceService: ServiceService;
  private discountService: DiscountService;

  constructor() {
    this.serviceService = new ServiceService();
    this.discountService = new DiscountService();
  }

  getCompanyServices = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyId = parseIdParam(req.params.company_id, 'company_id');
      const { query } = CompanyServicesQuerySchema.parse({ query: req.query });
      const [services, total] = await this.serviceService.getCompanyServicesPublic(companyId, query);
      const enriched = await this.enrichServices(services);
      res.json(successResponse(buildPaginatedResponse(enriched, total, query)));
    } catch (error: any) {
      if (error.message === 'Company not found') {
        return res.status(404).json(errorResponse(404, error.message));
      }
      next(error);
    }
  };

  createService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const companyId = parseIdParam(req.params.company_id, 'company_id');
      const userId = req.user?.userId!;

      const companyService = new CompanyService();
      const company = await companyService.findById(companyId);
      
      if (company.user_id !== userId && req.user?.role !== 'ADMIN') {
        return res.status(403).json(errorResponse(403, 'You are not the owner of this company'));
      }

      const service = await this.serviceService.create(companyId, req.body);
      const [enriched] = await this.enrichServices([service], true);
      res.status(201).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Company not found' || error.message === 'One or more categories not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  getCatalog = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = ServiceListQuerySchema.parse({ query: req.query });
      const [services, total] = await this.serviceService.getCatalog(validated.query);
      
      const enrichedServices = await this.enrichServices(services);
      res.status(200).json(successResponse(
        buildPaginatedResponse(enrichedServices, total, {
          page: validated.query.page,
          page_size: validated.query.page_size,
        })
      ));
    } catch (error: any) {
      next(error);
    }
  };

  getService = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      const service = await this.serviceService.findById(serviceId, true);
      const enriched = (await this.enrichServices([service]))[0];
      res.status(200).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Service not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  updateService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      const userId = req.user?.userId!;

      const isOwner = await this.serviceService.isOwner(serviceId, userId);
      if (!isOwner && req.user?.role !== 'ADMIN') {
        return res.status(403).json(errorResponse(403, 'Forbidden'));
      }

      const service = await this.serviceService.update(serviceId, req.body);
      const [enriched] = await this.enrichServices([service], true);
      res.status(200).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Service not found' || error.message === 'One or more categories not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  deleteService = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      const userId = req.user?.userId!;

      const isOwner = await this.serviceService.isOwner(serviceId, userId);
      if (!isOwner && req.user?.role !== 'ADMIN') {
        return res.status(403).json(errorResponse(403, 'Forbidden'));
      }

      await this.serviceService.delete(serviceId);
      res.status(204).send();
    } catch (error: any) {
      if (error.message === 'Service not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  private async enrichServices(services: Service[], afterWrite = false) {
    const ratings = await getRatings('services', services.map(({ id }) => id)).catch((error) => {
      if (!afterWrite) throw error;
      return new Map<number, Rating>();
    });
    
    return services.map((service) => {
      const discount = service.discount;
      const finalPrice = this.discountService.calculateFinalPrice(service.base_price, discount);
      
      const categories = service.service_categories?.filter(({ category }) => category.is_published).map((sc) => ({
        id: sc.category.id,
        title: sc.category.title,
      })) || [];

      return {
        id: service.id,
        company_id: service.company_id,
        company_title: service.company?.title || '',
        name: service.name,
        description: service.description,
        price: Number(service.base_price),
        final_price: finalPrice,
        discount: discount ? {
          id: discount.id,
          percentage: discount.percentage,
          start_at: discount.start_at,
          end_at: discount.end_at,
          is_active: this.discountService.isActive(discount),
        } : null,
        is_published: service.is_published,
        categories,
        ...(ratings.get(service.id) ?? emptyRating),
        created_at: service.created_at,
      };
    });
  }
}