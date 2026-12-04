import { Get, Param, QueryParam, UseBefore } from 'routing-controllers';
import { JsonController } from 'routing-controllers';

import dataSource from '../config/data-source';
import { OrderItem } from '../models/order-item.entity';
import { Order } from '../models/order.entity';
import SETTINGS from '../config/settings';
import { createServiceKeyMiddleware } from '../../../shared/src';
import { enrichOrder } from '../services/checkout.service';

const serviceKey = createServiceKeyMiddleware(SETTINGS.SERVICE_KEY);

@JsonController()
class InternalController {
    @Get('/orders/by-user/:userId')
    @UseBefore(serviceKey)
    async byUser(
        @Param('userId') userId: number,
        @QueryParam('limit') limit = 50,
        @QueryParam('offset') offset = 0,
    ) {
        const [items, total] = await dataSource.getRepository(Order).findAndCount({
            where: { user_id: userId },
            take: limit,
            skip: offset,
            order: { created_at: 'DESC' },
        });
        const enriched = await Promise.all(items.map((o) => enrichOrder(o.id)));
        return { items: enriched, total };
    }

    @Get('/orders/has-purchase')
    @UseBefore(serviceKey)
    async hasPurchase(
        @QueryParam('userId') userId: number,
        @QueryParam('carpetId') carpetId: number,
    ) {
        const count = await dataSource
            .getRepository(OrderItem)
            .createQueryBuilder('oi')
            .innerJoin('oi.order', 'o')
            .where('o.user_id = :userId', { userId })
            .andWhere('oi.carpet_id = :carpetId', { carpetId })
            .andWhere('o.status != :canceled', { canceled: 'CANCELED' })
            .getCount();

        return { purchased: count > 0 };
    }
}

export default InternalController;
