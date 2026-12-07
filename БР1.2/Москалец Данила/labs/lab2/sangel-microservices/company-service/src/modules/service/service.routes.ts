import { Router } from 'express';
import { ServiceController } from './service.controller';
import { DiscountController } from '../discount/discount.controller';
import { authMiddleware } from '../../middleware/auth.middleware';
import { validate } from '../../middleware/validation.middleware';
import { CreateServiceSchema, UpdateServiceSchema } from './service.dto';
import { DiscountSchema } from '../discount/discount.dto';

const router = Router();
const serviceController = new ServiceController();
const discountController = new DiscountController();

// Публичные маршруты
router.get('/services', serviceController.getCatalog);
router.get('/services/:service_id', serviceController.getService);
router.get('/companies/:company_id/services', serviceController.getCompanyServices);
router.get('/services/:service_id/discount', discountController.getDiscount);

// Маршруты владельца компании или администратора
router.post('/companies/:company_id/services', authMiddleware, validate(CreateServiceSchema), serviceController.createService);
router.put('/services/:service_id', authMiddleware, validate(UpdateServiceSchema), serviceController.updateService);
router.delete('/services/:service_id', authMiddleware, serviceController.deleteService);

// Управление скидками
router.post('/services/:service_id/discount', authMiddleware, validate(DiscountSchema), discountController.createDiscount);
router.put('/services/:service_id/discount', authMiddleware, validate(DiscountSchema), discountController.updateDiscount);
router.delete('/services/:service_id/discount', authMiddleware, discountController.deleteDiscount);

export default router;