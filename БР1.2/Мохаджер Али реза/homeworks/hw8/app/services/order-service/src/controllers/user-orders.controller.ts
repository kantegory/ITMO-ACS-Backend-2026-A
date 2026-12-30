import { Get, Req, UseBefore } from 'routing-controllers';

import dataSource from '../config/data-source';
import { Order } from '../models/order.entity';
import { EntityController } from '../common/entity-controller';
import { BaseController, createAuthMiddleware, RequestWithUser } from '../../../shared/src';
import SETTINGS from '../config/settings';
import { enrichOrder } from '../services/checkout.service';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

@EntityController({ baseRoute: '/users', entity: Order })
class UserOrdersController extends BaseController {
    @Get('/me/orders')
    @UseBefore(authMiddleware)
    async myOrders(@Req() request: RequestWithUser) {
        const orders = await dataSource.getRepository(Order).find({
            where: { user_id: request.user.id },
            order: { created_at: 'DESC' },
        });

        return await Promise.all(orders.map((o) => enrichOrder(o.id)));
    }
}

export default UserOrdersController;
