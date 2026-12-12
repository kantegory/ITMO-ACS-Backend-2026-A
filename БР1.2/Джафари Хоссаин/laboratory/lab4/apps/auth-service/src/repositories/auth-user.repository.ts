import { Repository } from 'typeorm';
import { AuthDataSource } from '../database/data-source';
import { AuthUser } from '../entities/auth-user.entity';

export function authUserRepository(): Repository<AuthUser> {
  return AuthDataSource.getRepository(AuthUser);
}
