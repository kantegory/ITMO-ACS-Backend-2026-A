import { Router } from 'express';
import { FindOptionsWhere, ILike } from 'typeorm';
import { z } from 'zod';
import { AuthService, toUserResponse } from '../auth/auth.service';
import { authMiddleware, AuthRequest } from '../../middleware/auth.middleware';
import { AppDataSource } from '../../config/database';
import { User, UserRole } from '../../entities/user.entity';
import { errorResponse, successResponse } from '../../common/dto';
import { buildPaginatedResponse } from '../../common/pagination';
import { parseIdParam } from '../../utils/parse-id-param';

const router = Router();
const auth = new AuthService();
const users = AppDataSource.getRepository(User);
const userList = z.object({
  page: z.coerce.number().int().min(1).max(10000000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().optional(),
  role: z.enum(UserRole).optional(),
  sort_by: z.enum(['created_at', 'email']).default('created_at'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});
const statsQuery = z.object({
  period: z.enum(['day', 'week', 'month']),
  from: z.iso.date(),
  to: z.iso.date(),
});

router.post('/validate', async (req, res, next) => {
  try {
    const user = typeof req.body?.token === 'string' ? await auth.validateToken(req.body.token) : null;
    if (!user) return res.status(401).json(errorResponse(401, 'Invalid or expired token'));
    res.json(user);
  } catch (error) {
    next(error);
  }
});

router.get('/users/:id', async (req, res, next) => {
  try {
    const id = parseIdParam(req.params.id, 'id');
    const user = await users.findOneBy({ id });
    if (!user) return res.status(404).json(errorResponse(404, 'User not found'));
    res.json(toUserResponse(user));
  } catch (error) {
    next(error);
  }
});

router.use('/admin', authMiddleware, (req: AuthRequest, res, next) => {
  if (req.user?.role !== UserRole.ADMIN) return res.status(403).json(errorResponse(403, 'Forbidden'));
  next();
});

router.get('/admin/users', async (req, res, next) => {
  try {
    const query = userList.parse(req.query);
    const where: FindOptionsWhere<User> = {};
    if (query.search) where.email = ILike(`%${query.search}%`);
    if (query.role) where.role = query.role;

    const [page, total] = await users.findAndCount({
      where,
      skip: (query.page - 1) * query.page_size,
      take: query.page_size,
      order: { [query.sort_by]: query.sort_order, id: query.sort_order },
    });
    res.json(successResponse(buildPaginatedResponse(page.map(toUserResponse), total, query)));
  } catch (error) {
    next(error);
  }
});

router.get('/admin/users/:id', async (req, res, next) => {
  try {
    const id = parseIdParam(req.params.id, 'id');
    const user = await users.findOneBy({ id });
    if (!user) return res.status(404).json(errorResponse(404, 'User not found'));
    res.json(successResponse(toUserResponse(user)));
  } catch (error) {
    next(error);
  }
});

router.delete('/admin/users/:id', async (req, res, next) => {
  try {
    const id = parseIdParam(req.params.id, 'id');
    const result = await users.delete(id);
    if (!result.affected) return res.status(404).json(errorResponse(404, 'User not found'));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

router.get('/admin/stats', async (req, res, next) => {
  try {
    const { period, from, to } = statsQuery.parse(req.query);
    const [total, rows] = await Promise.all([
      users.count(),
      users.createQueryBuilder('account')
        .select("TO_CHAR(DATE_TRUNC(:period, account.created_at), 'YYYY-MM-DD')", 'date')
        .addSelect('COUNT(*)', 'count')
        .where('account.created_at >= CAST(:from AS date)')
        .andWhere("account.created_at < CAST(:to AS date) + INTERVAL '1 day'")
        .setParameters({ period, from, to })
        .groupBy('date')
        .orderBy('date', 'ASC')
        .getRawMany<{ date: string; count: string }>(),
    ]);
    res.json({ total, dynamics: rows.map(({ date, count }) => ({ date, count: Number(count) })) });
  } catch (error) {
    next(error);
  }
});

export default router;
