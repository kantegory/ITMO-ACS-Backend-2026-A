import { Router } from 'express';
import { CompanyController } from './company.controller';
import { authMiddleware } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validation.middleware';
import { CreateCompanySchema, UpdateCompanySchema } from './company.dto';

const router = Router();
const companyController = new CompanyController();

// Публичные маршруты
router.get('/companies', companyController.list);
router.get('/companies/:id', companyController.get);

// Защищённые маршруты
router.get('/me/company', authMiddleware, companyController.getMyCompany);
router.post('/companies', authMiddleware, validate(CreateCompanySchema), companyController.create);
router.put('/companies/:id', authMiddleware, validate(UpdateCompanySchema), companyController.update);
router.delete('/companies/:id', authMiddleware, companyController.delete);

export default router;