import {
    Body,
    Delete,
    OnUndefined,
    Get,
    NotFoundError,
    Param,
    Patch,
    Post,
    QueryParam,
    Req,
    UseBefore,
} from 'routing-controllers';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

import dataSource from '../config/data-source';
import { Review } from '../models/review.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    RequestWithUser,
    assertAdminOrOwner,
} from '../../../shared/src';
import SETTINGS from '../config/settings';
import { carpetExists } from '../clients/catalog-client';
import { hasPurchased } from '../clients/order-client';
import { getUser } from '../clients/identity-client';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class ReviewCreateDto {
    @IsInt() @Min(1) @Max(5) @Type(() => Number) rating: number;
    @IsOptional() @IsString() @Type(() => String) comment?: string;
}

class ReviewUpdateDto {
    @IsOptional() @IsInt() @Min(1) @Max(5) @Type(() => Number) rating?: number;
    @IsOptional() @IsString() @Type(() => String) comment?: string;
}

@EntityController({ baseRoute: '/carpets', entity: Review })
export default class ReviewsController extends BaseController {
    @Get('/:id/reviews')
    async list(
        @Param('id') carpetId: number,
        @QueryParam('limit') limit = 20,
        @QueryParam('offset') offset = 0,
    ) {
        if (!(await carpetExists(carpetId))) throw new NotFoundError('Carpet not found');

        const [items] = await dataSource.getRepository(Review).findAndCount({
            where: { carpet_id: carpetId },
            take: limit,
            skip: offset,
            order: { created_at: 'DESC' },
        });

        return await Promise.all(
            items.map(async (r) => ({
                ...r,
                user: await getUser(r.user_id),
                carpet: { id: carpetId },
            })),
        );
    }

    @Post('/:id/reviews')
    @UseBefore(authMiddleware)
    async create(
        @Param('id') carpetId: number,
        @Body({ type: ReviewCreateDto }) dto: ReviewCreateDto,
        @Req() request: RequestWithUser,
    ) {
        if (!(await carpetExists(carpetId))) throw new NotFoundError('Carpet not found');

        const reviewRepo = dataSource.getRepository(Review);
        const exists = await reviewRepo.findOneBy({
            user_id: request.user.id,
            carpet_id: carpetId,
        });
        if (exists) {
            const err: any = new Error('Review already exists');
            err.httpCode = 409;
            throw err;
        }

        if (!(await hasPurchased(request.user.id, carpetId))) {
            const err: any = new Error('Review allowed only after purchase');
            err.httpCode = 403;
            throw err;
        }

        const review = await reviewRepo.save(
            reviewRepo.create({
                user_id: request.user.id,
                carpet_id: carpetId,
                rating: dto.rating,
                comment: dto.comment ?? null,
            }),
        );

        return { ...review, user: await getUser(review.user_id), carpet: { id: carpetId } };
    }

    @Patch('/:carpet_id/reviews/:review_id')
    @UseBefore(authMiddleware)
    async update(
        @Param('carpet_id') carpetId: number,
        @Param('review_id') reviewId: number,
        @Body({ type: ReviewUpdateDto }) dto: ReviewUpdateDto,
        @Req() request: RequestWithUser,
    ) {
        const review = await dataSource.getRepository(Review).findOneBy({
            id: reviewId,
            carpet_id: carpetId,
        });
        if (!review) throw new NotFoundError('Carpet or review not found');

        assertAdminOrOwner({
            requesterUserId: request.user.id,
            requesterRole: request.user.role,
            ownerUserId: review.user_id,
        });

        Object.assign(review, {
            ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
            ...(dto.comment !== undefined ? { comment: dto.comment } : {}),
        });

        const saved = await dataSource.getRepository(Review).save(review);
        return { ...saved, user: await getUser(saved.user_id), carpet: { id: carpetId } };
    }

    // Without an explicit status, routing-controllers maps void to 404.
    @OnUndefined(204)
    @Delete('/:carpet_id/reviews/:review_id')
    @UseBefore(authMiddleware)
    async remove(
        @Param('carpet_id') carpetId: number,
        @Param('review_id') reviewId: number,
        @Req() request: RequestWithUser,
    ) {
        const repo = dataSource.getRepository(Review);
        const review = await repo.findOneBy({ id: reviewId, carpet_id: carpetId });
        if (!review) throw new NotFoundError('Carpet or review not found');

        assertAdminOrOwner({
            requesterUserId: request.user.id,
            requesterRole: request.user.role,
            ownerUserId: review.user_id,
        });

        await repo.remove(review);
    }
}
