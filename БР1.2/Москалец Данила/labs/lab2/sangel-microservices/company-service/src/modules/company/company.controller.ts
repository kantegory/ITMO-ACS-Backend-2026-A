import { Request, Response, NextFunction } from 'express';
import { CompanyListQuerySchema } from './company.dto';
import { CompanyService } from './company.service';
import { successResponse, errorResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import { buildPaginatedResponse } from '../../common/pagination';
import { parseIdParam } from '../../utils/parse-id-param';

export class CompanyController {
  private companyService: CompanyService;

  constructor() {
    this.companyService = new CompanyService();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { query } = CompanyListQuerySchema.parse({ query: req.query });
      const [companies, total] = await this.companyService.findAll(query);
      res.json(successResponse(buildPaginatedResponse(companies, total, query)));
    } catch (error: any) {
      next(error);
    }
  };

  get = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = parseIdParam(req.params.id, 'id');
      const company = await this.companyService.getCompanyResponse(id);
      res.status(200).json(successResponse(company));
    } catch (error: any) {
      if (error.message === 'Company not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else {
        next(error);
      }
    }
  };

  create = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const company = await this.companyService.create(userId, req.body);
      
      const response = await this.companyService.getCompanyResponse(company.id, true);
      res.status(201).json(successResponse(response));
    } catch (error: any) {
      if (error.message === 'User already owns a company') {
        res.status(403).json(errorResponse(403, error.message));
      } else {
        next(error);
      }
    }
  };

  update = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const id = parseIdParam(req.params.id, 'id');
      const userId = req.user?.userId!;
      const isAdmin = req.user?.role === 'ADMIN';
      
      const company = await this.companyService.update(id, userId, req.body, isAdmin);
      const response = await this.companyService.getCompanyResponse(company.id, true);
      res.status(200).json(successResponse(response));
    } catch (error: any) {
      if (error.message === 'Company not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Forbidden') {
        res.status(403).json(errorResponse(403, error.message));
      } else {
        next(error);
      }
    }
  };

  delete = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const id = parseIdParam(req.params.id, 'id');
      const userId = req.user?.userId!;
      const isAdmin = req.user?.role === 'ADMIN';
      
      await this.companyService.delete(id, userId, isAdmin);
      res.status(204).send();
    } catch (error: any) {
      if (error.message === 'Company not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Forbidden') {
        res.status(403).json(errorResponse(403, error.message));
      } else {
        next(error);
      }
    }
  };

  getMyCompany = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.userId!;
      const company = await this.companyService.findByUserId(userId);
      
      if (!company) {
        return res.status(404).json(errorResponse(404, 'Company not found'));
      }
      
      const response = await this.companyService.getCompanyResponse(company.id);
      res.status(200).json(successResponse(response));
    } catch (error: any) {
      next(error);
    }
  };
}