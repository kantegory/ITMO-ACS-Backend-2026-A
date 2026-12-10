import { FindOptionsWhere } from 'typeorm';
import { Review } from '../../entities/review.entity';
import { AppDataSource } from '../../config/database';
import { CreateReviewDto, ReviewListQuery } from './review.dto';
import { queueReviewCreated } from '../../events/order.publisher';
import { RequestService } from '../request/request.service';
import { getServiceInfo } from '../../utils/services-client';

export interface Rating {
  avg_rating: number | null;
  total_reviews: number;
}

export class ReviewService {
  private reviewRepository = AppDataSource.getRepository(Review);
  private requestService = new RequestService();

  async list(query: ReviewListQuery, where: FindOptionsWhere<Review>) {
    const { page, page_size, sort_by, sort_order } = query;
    return this.reviewRepository.findAndCount({
      where,
      skip: (page - 1) * page_size,
      take: page_size,
      order: { [sort_by]: sort_order, id: sort_order },
    });
  }

  async create(userId: number, serviceId: number, dto: CreateReviewDto): Promise<Review> {
    const service = await getServiceInfo(serviceId);
    if (!service) throw new Error('Service not found');
    if (!await this.requestService.hasAcceptedRequest(userId, serviceId)) {
      throw new Error('You can only review services you have an accepted request for');
    }
    if (await this.reviewRepository.existsBy({ service_id: serviceId, user_id: userId })) {
      throw new Error('You have already reviewed this service');
    }

    return AppDataSource.transaction(async (manager) => {
      const review = await manager.save(Review, {
        user_id: userId,
        service_id: serviceId,
        company_id: service.company_id,
        rating: dto.rating,
        comment: dto.comment ?? null,
      });
      await queueReviewCreated(manager, review);
      return review;
    });
  }

  async delete(id: number, userId: number, isAdmin: boolean): Promise<void> {
    const review = await this.reviewRepository.findOneBy({ id });
    if (!review) throw new Error('Review not found');
    if (review.user_id !== userId && !isAdmin) throw new Error('Forbidden');
    await this.reviewRepository.delete(id);
  }

  async getRating(field: 'company_id' | 'service_id', id: number): Promise<Rating> {
    const ratings = await this.getRatings(field, [id]);
    return ratings[0] ?? { avg_rating: null, total_reviews: 0 };
  }

  async getRatings(field: 'company_id' | 'service_id', ids?: number[]): Promise<Array<Rating & { id: number }>> {
    if (ids?.length === 0) return [];
    const query = this.reviewRepository.createQueryBuilder('review')
      .select(`review.${field}`, 'id')
      .addSelect('AVG(review.rating)', 'avg_rating')
      .addSelect('COUNT(*)', 'total_reviews')
      .where(`review.${field} IS NOT NULL`)
      .groupBy(`review.${field}`);
    if (ids) query.andWhere(`review.${field} = ANY(:ids)`, { ids });
    const rows = await query.getRawMany<{ id: number; avg_rating: string; total_reviews: string }>();
    return rows.map(({ id, avg_rating, total_reviews }) => ({
      id,
      avg_rating: Number(avg_rating),
      total_reviews: Number(total_reviews),
    }));
  }
}
