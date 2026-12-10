import { EntityManager } from 'typeorm';
import { enqueueEvent, Exchanges, RoutingKeys } from 'event-bus';
import { Company } from '../entities/company.entity';
import { Service } from '../entities/service.entity';

export async function queueCompanyCreated(transaction: EntityManager, company: Pick<Company, 'id' | 'title' | 'user_id'>): Promise<void> {
  await enqueueEvent(transaction, Exchanges.COMPANY, RoutingKeys.COMPANY_CREATED, {
    companyId: company.id,
    title: company.title,
    ownerId: company.user_id,
  });
}

export async function queueServiceCreated(transaction: EntityManager, service: Service): Promise<void> {
  await enqueueEvent(transaction, Exchanges.COMPANY, RoutingKeys.SERVICE_CREATED, {
    serviceId: service.id,
    name: service.name,
    price: service.base_price,
    companyId: service.company_id,
  });
}