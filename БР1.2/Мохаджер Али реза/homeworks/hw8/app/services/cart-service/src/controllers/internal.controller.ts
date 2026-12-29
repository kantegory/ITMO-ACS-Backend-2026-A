import { Delete, OnUndefined, Get, NotFoundError, Param, UseBefore } from 'routing-controllers';
import { JsonController } from 'routing-controllers';

import dataSource from '../config/data-source';
import { Cart } from '../models/cart.entity';
import { CartItem } from '../models/cart-item.entity';
import SETTINGS from '../config/settings';
import { createServiceKeyMiddleware } from '../../../shared/src';
import { clearCartByUser } from '../services/cart.service';

const serviceKey = createServiceKeyMiddleware(SETTINGS.SERVICE_KEY);

@JsonController()
class InternalController {
    @Get('/carts/by-user/:userId')
    @UseBefore(serviceKey)
    async getByUser(@Param('userId') userId: number) {
        const cart = await dataSource.getRepository(Cart).findOne({ where: { user_id: userId } });
        if (!cart) throw new NotFoundError('Cart not found');

        const items = await dataSource.getRepository(CartItem).find({
            where: { cart: { id: cart.id } },
        });

        if (items.length === 0) throw new NotFoundError('Cart is empty');

        return {
            cart_id: cart.id,
            items: items.map((i) => ({ carpet_id: i.carpet_id, quantity: i.quantity })),
        };
    }

    @OnUndefined(204)
    @Delete('/carts/by-user/:userId')
    @UseBefore(serviceKey)
    async clearByUser(@Param('userId') userId: number) {
        await clearCartByUser(userId);
    }
}

export default InternalController;
