import { EntityManager } from 'typeorm';
import { enqueueEvent, Exchanges, RoutingKeys } from 'event-bus';
import { UserResponse } from '../modules/auth/auth.dto';

export async function queueUserRegistered(transaction: EntityManager, user: UserResponse): Promise<void> {
  await enqueueEvent(transaction, Exchanges.USER, RoutingKeys.USER_REGISTERED, {
    userId: user.id,
    email: user.email,
    role: user.role,
    firstName: user.first_name,
    lastName: user.last_name,
  });
}

export async function queueUserRoleUpdated(transaction: EntityManager, userId: number, oldRole: string, newRole: string): Promise<void> {
  await enqueueEvent(transaction, Exchanges.USER, RoutingKeys.USER_ROLE_UPDATED, {
    userId,
    oldRole,
    newRole,
  });
}