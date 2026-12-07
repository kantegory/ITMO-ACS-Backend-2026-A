import { AppDataSource } from './database';
import { Company } from '../entities/company.entity';
import { queueCompanyCreated } from '../events/company.publisher';

export async function backfillCompanyEvents(): Promise<void> {
  await AppDataSource.transaction(async (manager) => {
    const result = await manager.createQueryBuilder()
      .update(Company)
      .set({ owner_event_queued: true, updated_at: () => 'updated_at' })
      .where('NOT owner_event_queued')
      .returning(['id', 'title', 'user_id'])
      .execute();
    const companies = result.raw as Array<Pick<Company, 'id' | 'title' | 'user_id'>>;
    for (const company of companies) {
      await queueCompanyCreated(manager, company);
    }
  });
}
