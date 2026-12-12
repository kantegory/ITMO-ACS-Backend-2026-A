import { randomUUID } from 'crypto';
import { BadRequestError } from 'routing-controllers';

import dataSource from '../config/data-source';
import { Order } from '../models/order.entity';
import { OrderItem } from '../models/order-item.entity';
import { getCartByUser } from '../clients/cart-client';
import { reserveInventory, releaseInventory } from '../clients/catalog-client';
import { getCarpetsBatch } from '../clients/catalog-client';
import { publishEvent } from '../../../shared/src';

export async function checkout(userId: number, address: string) {
    let cartData;
    try {
        cartData = await getCartByUser(userId);
    } catch (e: any) {
        if (e.httpCode === 404) throw new BadRequestError('Cart is empty');
        throw e;
    }

    const reservationId = randomUUID();

    let reserved;
    try {
        reserved = await reserveInventory(reservationId, cartData.items);
    } catch (e: any) {
        if (e.httpCode === 409) throw new BadRequestError('Not enough stock');
        throw e;
    }

    const orderRepo = dataSource.getRepository(Order);
    const itemRepo = dataSource.getRepository(OrderItem);

    let savedOrder: Order;
    try {
        const order = orderRepo.create({
            user_id: userId,
            address,
            status: 'PENDING',
            total_price: '0',
            reservation_id: reservationId,
        });
        savedOrder = await orderRepo.save(order);

        let total = 0;
        for (const ri of reserved.items) {
            const price = Number(ri.price);
            total += price * ri.quantity;
            await itemRepo.save(
                itemRepo.create({
                    order: { id: savedOrder.id } as Order,
                    carpet_id: ri.carpet_id,
                    price: ri.price,
                    quantity: ri.quantity,
                }),
            );
        }

        savedOrder.total_price = String(total);
        await orderRepo.save(savedOrder);
    } catch (e) {
        await releaseInventory(reservationId);
        throw e;
    }

    // Очистка корзины — некритичный побочный эффект: выносим в асинхронную
    // очередь сообщений (RabbitMQ). cart-service подпишется на это событие.
    await publishEvent('order.created', {
        orderId: savedOrder.id,
        userId,
        items: cartData.items,
    });

    return await enrichOrder(savedOrder.id);
}

export async function enrichOrder(orderId: number) {
    const order = await dataSource.getRepository(Order).findOne({
        where: { id: orderId },
        relations: { items: true },
    });
    if (!order) return null;

    const carpets = await getCarpetsBatch(order.items.map((i) => i.carpet_id));
    const carpetMap = Object.fromEntries(carpets.map((c) => [c.id, c]));

    return {
        ...order,
        user: { id: order.user_id },
        items: order.items.map((i) => ({
            ...i,
            carpet: carpetMap[i.carpet_id] ?? { id: i.carpet_id },
        })),
    };
}

export async function cancelOrder(order: Order) {
    if (order.reservation_id) {
        await releaseInventory(order.reservation_id);
    } else if (order.items?.length) {
        await releaseInventory(
            undefined,
            order.items.map((i) => ({
                carpet_id: i.carpet_id,
                quantity: i.quantity,
            })),
        );
    }

    await publishEvent('order.cancelled', {
        orderId: order.id,
        userId: order.user_id,
    });
}
