import { Queues, setupConsumer, UserBindings } from 'event-bus';
import { z } from 'zod';
import { AppDataSource } from '../config/database';
import { User, UserRole } from '../entities/user.entity';
import { queueUserRoleUpdated } from '../events/user.publisher';

const companyCreated = z.object({ ownerId: z.number().int().positive().max(2147483647) });

export async function startUserConsumer(): Promise<void> {
  await setupConsumer(Queues.USER, UserBindings, async (data, routingKey) => {
    if (routingKey !== UserBindings[0].routingKey) return;
    const event = companyCreated.safeParse(data);
    if (!event.success) {
      console.error('Invalid company creation event');
      return;
    }

    const { ownerId } = event.data;
    await AppDataSource.transaction(async (manager) => {
      const result = await manager.update(
        User,
        { id: ownerId, role: UserRole.USER },
        { role: UserRole.OWNER },
      );
      if (result.affected) await queueUserRoleUpdated(manager, ownerId, UserRole.USER, UserRole.OWNER);
    });
  });
}
