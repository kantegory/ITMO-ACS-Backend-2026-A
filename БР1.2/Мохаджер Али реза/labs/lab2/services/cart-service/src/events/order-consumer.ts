import { consumeEvents } from '../../../shared/src';
import { clearCartByUser } from '../services/cart.service';

/**
 * Подписка cart-service на события заказов.
 * При `order.created` корзина пользователя очищается асинхронно
 * (вместо прежнего синхронного вызова из order-service).
 */
export async function startOrderConsumer(): Promise<void> {
    try {
        await consumeEvents(
            'cart.order-events',
            ['order.created'],
            async (routingKey, payload) => {
                if (routingKey === 'order.created' && payload?.userId != null) {
                    await clearCartByUser(Number(payload.userId));
                    console.log(
                        `[cart] cart cleared for user ${payload.userId} (order ${payload.orderId})`,
                    );
                }
            },
        );
    } catch (err) {
        console.error(
            '[cart] failed to start order consumer:',
            (err as Error).message,
        );
    }
}
