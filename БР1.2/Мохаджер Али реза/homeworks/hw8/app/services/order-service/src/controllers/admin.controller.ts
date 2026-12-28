import {
    Body,
    Get,
    NotFoundError,
    Param,
    Patch,
    QueryParam,
    UseBefore,
} from 'routing-controllers';
import { IsIn } from 'class-validator';
import { Type } from 'class-transformer';

import dataSource from '../config/data-source';
import { Order, OrderStatus } from '../models/order.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    requireAdmin,
} from '../../../shared/src';
import SETTINGS from '../config/settings';
import { enrichOrder } from '../services/checkout.service';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class OrderStatusUpdateDto {
    @IsIn(['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELED'])
    @Type(() => String)
    status: OrderStatus;
}

@EntityController({ baseRoute: '/admin', entity: Order })
class AdminOrdersController extends BaseController {
    @Get('/orders')
    @UseBefore(authMiddleware, requireAdmin)
    async orders(
        @QueryParam('status') status?: OrderStatus,
        @QueryParam('limit') limit = 50,
        @QueryParam('offset') offset = 0,
    ) {
        const where = status ? { status } : {};
        const items = await this.repository.find({
            where: where as any,
            take: limit,
            skip: offset,
            order: { created_at: 'DESC' },
        });
        return await Promise.all(items.map((o) => enrichOrder(o.id)));
    }

    @Patch('/orders/:id/status')
    @UseBefore(authMiddleware, requireAdmin)
    async updateOrderStatus(
        @Param('id') id: number,
        @Body({ type: OrderStatusUpdateDto }) body: OrderStatusUpdateDto,
    ) {
        const order = await dataSource.getRepository(Order).findOneBy({ id });
        if (!order) throw new NotFoundError('Order not found');
        order.status = body.status;
        await dataSource.getRepository(Order).save(order);
        return await enrichOrder(order.id);
    }
}

export default AdminOrdersController;
