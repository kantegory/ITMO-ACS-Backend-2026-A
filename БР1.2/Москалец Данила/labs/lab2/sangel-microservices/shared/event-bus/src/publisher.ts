import { getChannel } from './connection';
import { bindQueue } from './consumer';
import { AnalyticsBindings, CompanyBindings, Exchanges, Queues, UserBindings } from './events';

export async function setupExchanges(): Promise<void> {
  const channel = await getChannel();
  for (const exchange of Object.values(Exchanges)) {
    await channel.assertExchange(exchange, 'topic', { durable: true });
  }

  await bindQueue(Queues.ANALYTICS, AnalyticsBindings);
  await bindQueue(Queues.COMPANY, CompanyBindings);
  await bindQueue(Queues.USER, UserBindings);
}

export async function publishEvent<T extends object>(
  exchange: string,
  routingKey: string,
  data: T & { timestamp?: string },
): Promise<void> {
  const channel = await getChannel();
  const message = Buffer.from(JSON.stringify({
    ...data,
    timestamp: data.timestamp ?? new Date().toISOString(),
  }));

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`RabbitMQ did not confirm ${routingKey}`)), 5000);
    channel.publish(exchange, routingKey, message, { persistent: true }, (error) => {
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve();
    });
  });
}
