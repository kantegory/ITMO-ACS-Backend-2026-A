import { Router } from 'express';
import { AppDataSource } from '../../config/database';
import { Company } from '../../entities/company.entity';
import { Service } from '../../entities/service.entity';
import { parseIdParam } from '../../utils/parse-id-param';

const router = Router();
const companies = AppDataSource.getRepository(Company);
const services = AppDataSource.getRepository(Service);

router.get('/stats', async (_req, res, next) => {
  try {
    const [companyCount, serviceCount] = await Promise.all([companies.count(), services.count()]);
    res.json({ companies: companyCount, services: serviceCount });
  } catch (error) {
    next(error);
  }
});

router.get('/companies/:id', async (req, res, next) => {
  try {
    const id = parseIdParam(req.params.id, 'id');
    const company = await companies.findOneBy({ id });
    if (!company) return res.status(404).json({ error: { code: 404, message: 'Company not found' } });
    res.json({ id, title: company.title, owner_id: company.user_id });
  } catch (error) {
    next(error);
  }
});

router.get('/services', async (_req, res, next) => {
  try {
    res.json(await services.find({ select: ['id', 'company_id'] }));
  } catch (error) {
    next(error);
  }
});

router.get('/services/:id', async (req, res, next) => {
  try {
    const id = parseIdParam(req.params.id, 'id');
    const service = await services.findOne({ where: { id }, relations: ['company'] });
    if (!service) return res.status(404).json({ error: { code: 404, message: 'Service not found' } });
    res.json({
      id, name: service.name, company_id: service.company_id, company_title: service.company.title,
      owner_id: service.company.user_id, base_price: Number(service.base_price), is_published: service.is_published,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
