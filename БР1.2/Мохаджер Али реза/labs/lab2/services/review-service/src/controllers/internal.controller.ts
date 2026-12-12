import { Get, Param, QueryParam, UseBefore } from 'routing-controllers';
import { JsonController } from 'routing-controllers';

import dataSource from '../config/data-source';
import { Review } from '../models/review.entity';
import SETTINGS from '../config/settings';
import { createServiceKeyMiddleware } from '../../../shared/src';

const serviceKey = createServiceKeyMiddleware(SETTINGS.SERVICE_KEY);

@JsonController()
class InternalController {
    @Get('/reviews/by-user/:userId')
    @UseBefore(serviceKey)
    async byUser(@Param('userId') userId: number) {
        return await dataSource.getRepository(Review).find({
            where: { user_id: userId },
            order: { created_at: 'DESC' },
        });
    }

    @Get('/reviews/aggregate')
    @UseBefore(serviceKey)
    async aggregateBatch(@QueryParam('ids') ids: string) {
        const idList = ids
            .split(',')
            .map((x) => parseInt(x, 10))
            .filter((n) => !isNaN(n));

        const repo = dataSource.getRepository(Review);
        const items = await Promise.all(
            idList.map(async (carpet_id) => {
                const raw = await repo
                    .createQueryBuilder('r')
                    .select('AVG(r.rating)', 'avg')
                    .addSelect('COUNT(*)', 'count')
                    .where('r.carpet_id = :id', { id: carpet_id })
                    .getRawOne<{ avg: string | null; count: string }>();

                return {
                    carpet_id,
                    avg_rating: raw?.avg ? Number(raw.avg) : null,
                    count: raw?.count ? parseInt(raw.count, 10) : 0,
                };
            }),
        );

        return { items };
    }

    @Get('/reviews/by-carpet/:carpetId/aggregate')
    @UseBefore(serviceKey)
    async aggregateOne(@Param('carpetId') carpetId: number) {
        const repo = dataSource.getRepository(Review);
        const raw = await repo
            .createQueryBuilder('r')
            .select('AVG(r.rating)', 'avg')
            .addSelect('COUNT(*)', 'count')
            .where('r.carpet_id = :id', { id: carpetId })
            .getRawOne<{ avg: string | null; count: string }>();

        return {
            carpet_id: carpetId,
            avg_rating: raw?.avg ? Number(raw.avg) : null,
            count: raw?.count ? parseInt(raw.count, 10) : 0,
        };
    }
}

export default InternalController;
