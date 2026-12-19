import amqp, { Channel, ChannelModel, ConsumeMessage } from 'amqplib';

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@rabbitmq:5672';
const MAX_RETRIES = 10;
const RETRY_DELAY = 3000; // 3 секунды
const RECONNECT_DELAY = 5000;

let connection: ChannelModel | null = null;
let channel: Channel | null = null;
let reconnecting = false;
let onReady: (() => void) | null = null;

async function wait(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function attachHandlers(conn: ChannelModel) {
    conn.on('error', (err: Error) => {
        console.error('RabbitMQ connection error:', err.message);
    });
    conn.on('close', () => {
        console.error('RabbitMQ connection closed, will reconnect...');
        channel = null;
        connection = null;
        scheduleReconnect();
    });
}

function scheduleReconnect() {
    if (reconnecting) return;
    reconnecting = true;
    setTimeout(async () => {
        reconnecting = false;
        try {
            await getRabbitChannel();
            console.log('RabbitMQ reconnected');
            if (onReady) onReady();
        } catch (err) {
            console.error('RabbitMQ reconnect failed, retrying...');
            scheduleReconnect();
        }
    }, RECONNECT_DELAY);
}

export function setRabbitReadyHandler(handler: () => void) {
    onReady = handler;
}

export async function getRabbitChannel(): Promise<Channel> {
    if (channel) return channel;

    for (let i = 0; i < MAX_RETRIES; i++) {
        try {
            connection = await amqp.connect(RABBITMQ_URL);
            attachHandlers(connection);
            channel = await connection.createChannel();
            channel.on('error', (err: Error) => {
                console.error('RabbitMQ channel error:', err.message);
            });
            channel.on('close', () => {
                console.error('RabbitMQ channel closed');
                channel = null;
            });
            await channel.assertExchange('restaurant.events', 'fanout', { durable: true });
            console.log('RabbitMQ connected');
            return channel;
        } catch (err) {
            console.log(`RabbitMQ not ready, retry ${i + 1}/${MAX_RETRIES}...`);
            await wait(RETRY_DELAY);
        }
    }

    throw new Error('RabbitMQ connection failed after retries');
}

export async function publishEvent(event: string, data: any) {
    const ch = await getRabbitChannel();
    ch.publish('restaurant.events', '', Buffer.from(JSON.stringify({ event, data })));
    console.log(`Published event: ${event}`, data);
}

export async function subscribeToEvents(callback: (event: string, data: any) => void) {
    const ch = await getRabbitChannel();

    const queue = await ch.assertQueue('', { exclusive: true });
    await ch.bindQueue(queue.queue, 'restaurant.events', '');

    await ch.consume(queue.queue, (msg: ConsumeMessage | null) => {
        if (msg) {
            try {
                const { event, data } = JSON.parse(msg.content.toString());
                callback(event, data);
                ch.ack(msg);
            } catch (err) {
                console.error('Failed to handle RabbitMQ message:', err);
                ch.nack(msg, false, false);
            }
        }
    });

    console.log('Subscribed to restaurant.events');
}
