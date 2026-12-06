import { EntityManager } from 'typeorm';
import { enqueueEvent, Exchanges, RoutingKeys } from 'event-bus';
import { Request } from '../entities/request.entity';
import { Review } from '../entities/review.entity';

export async function queueRequestCreated(transaction: EntityManager, request: Request): Promise<void> {
  await enqueueEvent(transaction, Exchanges.REQUEST, RoutingKeys.REQUEST_CREATED, {
    requestId: request.id,
    serviceId: request.service_id,
    userId: request.user_id,
    status: request.status,
  });
}

export async function queueRequestStatusChanged(
  transaction: EntityManager,
  requestId: number,
  oldStatus: string,
  newStatus: string,
  changedBy: number
): Promise<void> {
  await enqueueEvent(transaction, Exchanges.REQUEST, RoutingKeys.REQUEST_STATUS_CHANGED, {
    requestId,
    oldStatus,
    newStatus,
    changedBy,
  });
}

export async function queueReviewCreated(transaction: EntityManager, review: Review): Promise<void> {
  await enqueueEvent(transaction, Exchanges.REVIEW, RoutingKeys.REVIEW_CREATED, {
    reviewId: review.id,
    serviceId: review.service_id,
    userId: review.user_id,
    rating: review.rating,
    comment: review.comment || undefined,
  });
}