import { AnalyticsBindings, Queues, setupConsumer } from 'event-bus';

export async function startAnalyticsConsumer(): Promise<void> {
  await setupConsumer(Queues.ANALYTICS, AnalyticsBindings, async (_data, routingKey) => {
    console.log(`Analytics received: ${routingKey}`);
  });
}
