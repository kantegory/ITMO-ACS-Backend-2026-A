import { CompanyBindings, Queues, setupConsumer } from 'event-bus';

export async function startCompanyConsumer(): Promise<void> {
  await setupConsumer(Queues.COMPANY, CompanyBindings, async (_data, routingKey) => {
    console.log(`Company Service received: ${routingKey}`);
  });
}
