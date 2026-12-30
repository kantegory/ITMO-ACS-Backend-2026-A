/**
 * Тонкая обёртка над RabbitMQ (amqplib) для асинхронного обмена событиями.
 *
 * Используется topic-exchange `carpetshop.events`:
 *   - order-service публикует `order.created`, `order.cancelled`
 *   - cart-service подписывается на `order.created` и асинхронно чистит корзину
 *
 * Подключение ленивое и с ретраями — сервис не падает, если RabbitMQ ещё не поднят.
 */
import amqp, { Channel, ChannelModel } from 'amqplib';

export const EVENTS_EXCHANGE = 'carpetshop.events';

const RABBITMQ_URL =
    process.env.RABBITMQ_URL || 'amqp://guest:guest@rabbitmq:5672';

let connection: ChannelModel | undefined;
let channel: Channel | undefined;
let connecting: Promise<Channel> | undefined;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function connect(): Promise<Channel> {
    const maxAttempts = 15;
    for (let attempt = 1; ; attempt++) {
        try {
            connection = await amqp.connect(RABBITMQ_URL);
            connection.on('error', () => undefined);
            connection.on('close', () => {
                connection = undefined;
                channel = undefined;
                connecting = undefined;
            });
            channel = await connection.createChannel();
            await channel.assertExchange(EVENTS_EXCHANGE, 'topic', {
                durable: true,
            });
            console.log(`[events] connected to RabbitMQ (${RABBITMQ_URL})`);
            return channel;
        } catch (err) {
            if (attempt >= maxAttempts) throw err;
            console.warn(
                `[events] RabbitMQ not ready (attempt ${attempt}/${maxAttempts}), retrying...`,
            );
            await sleep(2000);
        }
    }
}

async function getChannel(): Promise<Channel> {
    if (channel) return channel;
    if (!connecting) connecting = connect();
    return connecting;
}

/** Опубликовать доменное событие. Ошибки логируются, но не пробрасываются. */
export async function publishEvent(
    routingKey: string,
    payload: unknown,
): Promise<void> {
    try {
        const ch = await getChannel();
        ch.publish(
            EVENTS_EXCHANGE,
            routingKey,
            Buffer.from(JSON.stringify(payload)),
            { contentType: 'application/json', persistent: true },
        );
        console.log(`[events] published ${routingKey}`);
    } catch (err) {
        console.error(
            `[events] publish failed for ${routingKey}:`,
            (err as Error).message,
        );
    }
}

/** Подписаться на события по routing-ключам (durable-очередь). */
export async function consumeEvents(
    queue: string,
    routingKeys: string[],
    handler: (routingKey: string, payload: any) => Promise<void> | void,
): Promise<void> {
    const ch = await getChannel();
    await ch.assertQueue(queue, { durable: true });
    for (const rk of routingKeys) {
        await ch.bindQueue(queue, EVENTS_EXCHANGE, rk);
    }
    await ch.consume(queue, async (msg) => {
        if (!msg) return;
        try {
            const payload = JSON.parse(msg.content.toString());
            await handler(msg.fields.routingKey, payload);
            ch.ack(msg);
        } catch (err) {
            console.error(
                `[events] handler error on ${msg.fields.routingKey}:`,
                (err as Error).message,
            );
            // не возвращаем в очередь, чтобы не зациклить «ядовитое» сообщение
            ch.nack(msg, false, false);
        }
    });
    console.log(`[events] consuming "${queue}" <- [${routingKeys.join(', ')}]`);
}
