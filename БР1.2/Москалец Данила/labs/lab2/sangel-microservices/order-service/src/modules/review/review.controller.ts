import { Request, Response, NextFunction } from 'express';
import { ReviewService } from './review.service';
import { Review } from '../../entities/review.entity';
import { successResponse, errorResponse } from '../../common/dto';
import { AuthRequest } from '../../middleware/auth.middleware';
import { buildPaginatedResponse } from '../../common/pagination';
import { ReviewListQuerySchema } from './review.dto';
import { parseIdParam } from '../../utils/parse-id-param';
import { getCompanyInfo, getServiceInfo, getUserInfo } from '../../utils/services-client';

export class ReviewController {
  private reviewService = new ReviewService();

  getMyReviews = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const { query } = ReviewListQuerySchema.parse({ query: req.query });
      const [reviews, total] = await this.reviewService.list(query, { user_id: req.user!.userId });
      res.json(successResponse(buildPaginatedResponse(await this.enrichReviews(reviews), total, query)));
    } catch (error) {
      next(error);
    }
  };

  getServiceReviews = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      const service = await getServiceInfo(serviceId);
      if (!service?.is_published) return res.status(404).json(errorResponse(404, 'Service not found'));
      const { query } = ReviewListQuerySchema.parse({ query: req.query });
      const [[reviews, total], rating] = await Promise.all([
        this.reviewService.list(query, { service_id: serviceId }),
        this.reviewService.getRating('service_id', serviceId),
      ]);
      res.json(successResponse({ ...rating, ...buildPaginatedResponse(await this.enrichReviews(reviews), total, query) }));
    } catch (error) {
      next(error);
    }
  };

  getCompanyReviews = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const companyId = parseIdParam(req.params.company_id, 'company_id');
      if (!await getCompanyInfo(companyId)) return res.status(404).json(errorResponse(404, 'Company not found'));
      const { query } = ReviewListQuerySchema.parse({ query: req.query });
      const [[reviews, total], rating] = await Promise.all([
        this.reviewService.list(query, { company_id: companyId }),
        this.reviewService.getRating('company_id', companyId),
      ]);
      res.json(successResponse({ ...rating, ...buildPaginatedResponse(await this.enrichReviews(reviews), total, query) }));
    } catch (error) {
      next(error);
    }
  };

  createReview = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const serviceId = parseIdParam(req.params.service_id, 'service_id');
      const review = await this.reviewService.create(req.user!.userId, serviceId, req.body);
      const [enriched] = await this.enrichReviews([review]);
      res.status(201).json(successResponse(enriched));
    } catch (error: any) {
      if (error.message === 'Service not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'You can only review services you have an accepted request for') {
        res.status(403).json(errorResponse(403, error.message));
      } else if (error.message === 'You have already reviewed this service') {
        res.status(409).json(errorResponse(409, error.message));
      } else {
        next(error);
      }
    }
  };

  deleteReview = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const reviewId = parseIdParam(req.params.review_id, 'review_id');
      await this.reviewService.delete(reviewId, req.user!.userId, req.user!.role === 'ADMIN');
      res.status(204).send();
    } catch (error: any) {
      if (error.message === 'Review not found') {
        res.status(404).json(errorResponse(404, error.message));
      } else if (error.message === 'Forbidden') {
        res.status(403).json(errorResponse(403, error.message));
      } else {
        next(error);
      }
    }
  };

  private async enrichReviews(reviews: Review[]) {
    return Promise.all(reviews.map(async (review) => {
      const [service, user] = await Promise.all([
        getServiceInfo(review.service_id).catch(() => null),
        getUserInfo(review.user_id).catch(() => null),
      ]);
      return {
        id: review.id,
        service_id: review.service_id,
        service_name: service?.name ?? '',
        company_id: review.company_id ?? service?.company_id ?? null,
        company_title: service?.company_title ?? '',
        user: user ?? { id: review.user_id, first_name: '', last_name: '' },
        rating: review.rating,
        comment: review.comment,
        created_at: review.created_at,
      };
    }));
  }
}
