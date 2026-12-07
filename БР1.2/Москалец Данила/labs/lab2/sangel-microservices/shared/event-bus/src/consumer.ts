import { setTimeout } from 'node:timers/promises';
import { getChannel } from './connection';

export async function bindQueue(queueName: string, bindings: { exchange: string; routingKey: string }[]) {
  const channel = await getChannel();
  await channel.assertQueue(queueName, { durable: true });
  for (const { exchange, routingKey } of bindings) {
    await channel.bindQueue(queueName, exchange, routingKey);
  }
  return channel;
}

export async function setupConsumer(
  queueName: string,
  bindings: { exchange: string; routingKey: string }[],
  handler: (data: unknown, routingKey: string) => Promise<void>,
): Promise<void> {
  const channel = await bindQueue(queueName, bindings);
  await channel.prefetch(1);
  await channel.consume(queueName, async (message) => {
    if (!message) {
      console.error(`RabbitMQ cancelled the consumer for ${queueName}`);
      process.exit(1);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(message.content.toString());
    } catch {
      console.error(`Invalid JSON for ${message.fields.routingKey} in ${queueName}`);
      channel.nack(message, false, false);
      return;
    }

    try {
      await handler(payload, message.fields.routingKey);
      channel.ack(message);
    } catch (error) {
      console.error(`Failed to process ${message.fields.routingKey} from ${queueName}:`, error);
      await setTimeout(1000);
      channel.nack(message, false, true);
    }
  });
}
