import dataSource from '../config/data-source';
import { Cart } from '../models/cart.entity';
import { CartItem } from '../models/cart-item.entity';

/** Удаляет все позиции корзины пользователя. Идемпотентно. */
export async function clearCartByUser(userId: number): Promise<void> {
    const cart = await dataSource
        .getRepository(Cart)
        .findOne({ where: { user_id: userId } });
    if (!cart) return;
    await dataSource.getRepository(CartItem).delete({ cart: { id: cart.id } });
}
