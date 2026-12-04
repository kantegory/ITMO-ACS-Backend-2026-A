import { Get, Req, UseBefore } from 'routing-controllers';

import dataSource from '../config/data-source';
import { Review } from '../models/review.entity';
import { EntityController } from '../common/entity-controller';
import { BaseController, createAuthMiddleware, RequestWithUser } from '../../../shared/src';
import SETTINGS from '../config/settings';
import { getCarpetsBatch } from '../clients/catalog-batch';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

@EntityController({ baseRoute: '/users', entity: Review })
class UserReviewsController extends BaseController {
    @Get('/me/reviews')
    @UseBefore(authMiddleware)
    async myReviews(@Req() request: RequestWithUser) {
        const reviews = await dataSource.getRepository(Review).find({
            where: { user_id: request.user.id },
            order: { created_at: 'DESC' },
        });

        const carpets = await getCarpetsBatch(reviews.map((r) => r.carpet_id));
        const carpetMap = Object.fromEntries(carpets.map((c) => [c.id, c]));

        return reviews.map((r) => ({
            ...r,
            carpet: carpetMap[r.carpet_id] ?? { id: r.carpet_id },
        }));
    }
}

export default UserReviewsController;
