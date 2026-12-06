import { Response, NextFunction } from 'express';
import { AdminService } from './admin.service';
import { successResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import {
  ActivityReportQuerySchema, CompanyListQuerySchema, CompanyReportQuerySchema, RequestListQuerySchema, UserListQuerySchema,
} from './admin.dto';
import { parseIdParam } from '../../utils/parse-id-param';

export class AdminController {
  private adminService = new AdminService();

  listUsers = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const query = UserListQuerySchema.parse(req.query);
      res.json(successResponse(await this.adminService.findAllUsers(query, req.headers.authorization!)));
    } catch (error) {
      next(error);
    }
  };

  getUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = parseIdParam(req.params.user_id, 'user_id');
      res.json(successResponse(await this.adminService.findUserById(userId, req.headers.authorization!)));
    } catch (error) {
      next(error);
    }
  };

  deleteUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const userId = parseIdParam(req.params.user_id, 'user_id');
      await this.adminService.deleteUser(userId, req.headers.authorization!);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  };

  listCompanies = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const query = CompanyListQuerySchema.parse(req.query);
      res.json(successResponse(await this.adminService.findAllCompanies(query)));
    } catch (error) {
      next(error);
    }
  };

  listRequests = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const query = RequestListQuerySchema.parse(req.query);
      res.json(successResponse(await this.adminService.findAllRequests(query, req.headers.authorization!)));
    } catch (error) {
      next(error);
    }
  };

  getActivityReport = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const query = ActivityReportQuerySchema.parse(req.query);
      res.json(successResponse(await this.adminService.getActivityReport(query, req.headers.authorization!)));
    } catch (error) {
      next(error);
    }
  };

  getCompanyReport = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const companyId = parseIdParam(req.params.company_id, 'company_id');
      const query = CompanyReportQuerySchema.parse(req.query);
      res.json(successResponse(await this.adminService.getCompanyReport(companyId, query, req.headers.authorization!)));
    } catch (error) {
      next(error);
    }
  };
}
