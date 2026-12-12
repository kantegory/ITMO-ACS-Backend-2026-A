import { Repository } from 'typeorm';
import { UserDataSource } from '../database/data-source';
import { User } from '../entities/user.entity';
import { UserProfile } from '../entities/user-profile.entity';

export function userRepository(): Repository<User> {
  return UserDataSource.getRepository(User);
}

export function userProfileRepository(): Repository<UserProfile> {
  return UserDataSource.getRepository(UserProfile);
}
