import { IsNull } from 'typeorm';
import { AppDataSource } from './database';
import { Request } from '../entities/request.entity';
import { Review } from '../entities/review.entity';
import { getServiceCompanyIds } from '../utils/services-client';

export async function backfillCompanyIds(): Promise<void> {
  const hasLegacyRows = await Promise.all([Request, Review].map((entity) =>
    AppDataSource.getRepository(entity).existsBy({ company_id: IsNull() }),
  ));
  if (!hasLegacyRows.some(Boolean)) return;

  const services = await getServiceCompanyIds();
  await AppDataSource.transaction(async (manager) => {
    for (let offset = 0; offset < services.length; offset += 1000) {
      const batch = JSON.stringify(services.slice(offset, offset + 1000));
      for (const table of ['requests', 'reviews']) {
        await manager.query(
          `UPDATE ${table} AS record
           SET company_id = service.company_id
           FROM jsonb_to_recordset($1::jsonb) AS service(id integer, company_id integer)
           WHERE record.company_id IS NULL AND record.service_id = service.id`,
          [batch],
        );
      }
    }
  });
}
