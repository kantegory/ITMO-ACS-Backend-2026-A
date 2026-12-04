import amqp, { type Channel, type Connection } from 'amqplib';
import { ALL_QUEUES } from './queues';
import { requiredEnv } from './config';

export const RABBITMQ_URL = requiredEnv('RABBITMQ_URL');

let connection: Connection | null = null;
let channel: Channel | null = null;

function restartOnDisconnect(kind: string, error?: unknown): never {
  console.error(`RabbitMQ ${kind} closed`, error ?? '');
  process.exit(1);
}

export async function getRabbitChannel(): Promise<Channel> {
  if (channel) return channel;
  connection = await amqp.connect(RABBITMQ_URL);
  connection.once('error', error => restartOnDisconnect('connection', error));
  connection.once('close', () => restartOnDisconnect('connection'));
  channel = await connection.createChannel();
  channel.once('error', error => restartOnDisconnect('channel', error));
  channel.once('close', () => restartOnDisconnect('channel'));
  for (const name of ALL_QUEUES) {
    await channel.assertQueue(name, { durable: true });
  }
  return channel;
}

export function parseMessage<T>(content: Buffer): T {
  return JSON.parse(content.toString('utf8')) as T;
}

export function publishJson(queue: string, payload: unknown): void {
  if (!channel) throw new Error('RabbitMQ channel is not initialized');
  channel.sendToQueue(queue, Buffer.from(JSON.stringify(payload)), { persistent: true });
}
