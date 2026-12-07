import { Router } from 'express';
import { SelectQueryBuilder } from 'typeorm';
import { z } from 'zod';
import { AppDataSource } from '../../config/database';
import { Request, RequestStatus } from '../../entities/request.entity';
import { Review } from '../../entities/review.entity';
import { authMiddleware, roleMiddleware } from '../../middleware/auth.middleware';
import { RequestListQuerySchema } from '../request/request.dto';
import { RequestService } from '../request/request.service';
import { RequestController } from '../request/request.controller';
import { ReviewService } from '../review/review.service';
import { buildPaginatedResponse } from '../../common/pagination';
import { parseIdParam } from '../../utils/parse-id-param';

const router = Router();
const requests = AppDataSource.getRepository(Request);
const reviews = AppDataSource.getRepository(Review);
const requestService = new RequestService();
const requestController = new RequestController();
const reviewService = new ReviewService();
const idSchema = z.number().int().positive().max(2147483647);
const reportDates = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from || !to || from <= to, 'from must be on or before to');

type ReportDates = z.infer<typeof reportDates>;

function applyDates<T extends Request | Review>(query: SelectQueryBuilder<T>, { from, to }: ReportDates) {
  if (from) query.andWhere(`${query.alias}.created_at >= CAST(:from AS date)`, { from });
  if (to) query.andWhere(`${query.alias}.created_at < CAST(:to AS date) + INTERVAL '1 day'`, { to });
  return query;
}

async function countByStatus(query: SelectQueryBuilder<Request>) {
  const rows = await query.clone().select('request.status', 'status')
    .addSelect('COUNT(*)', 'count').groupBy('request.status')
    .getRawMany<{ status: RequestStatus; count: string }>();
  const counts = { pending: 0, accepted: 0, rejected: 0, cancelled: 0 };
  for (const { status, count } of rows) {
    const key = status.toLowerCase() as keyof typeof counts;
    counts[key] = Number(count);
  }
  return counts;
}

router.post('/ratings/:resource', async (req, res, next) => {
  try {
    const resource = z.enum(['companies', 'services']).parse(req.params.resource);
    const { ids } = z.object({ ids: z.array(idSchema).max(100).optional() }).parse(req.body);
    res.json(await reviewService.getRatings(resource === 'companies' ? 'company_id' : 'service_id', ids));
  } catch (error) {
    next(error);
  }
});

router.use('/admin', authMiddleware, roleMiddleware(['ADMIN']));

router.get('/admin/requests', async (req, res, next) => {
  try {
    const query = RequestListQuerySchema.shape.query.extend({
      company_id: z.coerce.number().pipe(idSchema).optional(),
    }).parse(req.query);
    const [items, total] = await requestService.list(query, { company_id: query.company_id });
    res.json(buildPaginatedResponse(await requestController.enrichRequests(items), total, query));
  } catch (error) {
    next(error);
  }
});

router.get('/admin/stats', async (req, res, next) => {
  try {
    const dates = reportDates.parse(req.query);
    const query = applyDates(requests.createQueryBuilder('request'), dates);
    const [requestCount, reviewCount, statuses, top] = await Promise.all([
      requests.count(),
      reviews.count(),
      countByStatus(query),
      query.clone().select('request.company_id', 'id').addSelect('COUNT(*)', 'count')
        .andWhere('request.company_id IS NOT NULL')
        .andWhere('request.status = :status', { status: RequestStatus.ACCEPTED })
        .groupBy('request.company_id').orderBy('count', 'DESC').addOrderBy('request.company_id', 'ASC')
        .limit(10).getRawMany<{ id: number; count: string }>(),
    ]);
    const ratings = await reviewService.getRatings('company_id', top.map(({ id }) => id));
    const byId = new Map(ratings.map(({ id, avg_rating }) => [id, avg_rating]));
    res.json({
      requests: requestCount,
      reviews: reviewCount,
      requests_by_status: statuses,
      top_companies: top.map(({ id, count }) => ({
        id, requests_accepted: Number(count), avg_rating: byId.get(id) ?? null,
      })),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/admin/companies/:id/report', async (req, res, next) => {
  try {
    const companyId = parseIdParam(req.params.id, 'id');
    const dates = reportDates.parse(req.query);
    const query = applyDates(requests.createQueryBuilder('request')
      .where('request.company_id = :companyId', { companyId }), dates);
    const reviewQuery = applyDates(reviews.createQueryBuilder('review')
      .where('review.company_id = :companyId', { companyId }), dates);

    const [statuses, top, rating, serviceRatings] = await Promise.all([
      countByStatus(query),
      query.clone().select('request.service_id', 'service_id').addSelect('COUNT(*)', 'count')
        .groupBy('request.service_id').orderBy('count', 'DESC').addOrderBy('request.service_id', 'ASC')
        .limit(10).getRawMany<{ service_id: number; count: string }>(),
      reviewQuery.clone().select('AVG(review.rating)', 'avg_rating').addSelect('COUNT(*)', 'total_reviews')
        .getRawOne<{ avg_rating: string | null; total_reviews: string }>(),
      reviewQuery.clone().select('review.service_id', 'id').addSelect('AVG(review.rating)', 'avg_rating')
        .groupBy('review.service_id').getRawMany<{ id: number; avg_rating: string }>(),
    ]);
    const byId = new Map(serviceRatings.map(({ id, avg_rating }) => [id, Number(avg_rating)]));
    res.json({
      company_id: companyId,
      period: { from: dates.from ?? 'all', to: dates.to ?? 'all' },
      requests_total: Object.values(statuses).reduce((sum, count) => sum + count, 0),
      requests_by_status: statuses,
      top_services: top.map(({ service_id, count }) => ({
        service_id, requests_count: Number(count), avg_rating: byId.get(service_id) ?? null,
      })),
      avg_rating: rating?.avg_rating == null ? null : Number(rating.avg_rating),
      total_reviews: Number(rating?.total_reviews ?? 0),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
