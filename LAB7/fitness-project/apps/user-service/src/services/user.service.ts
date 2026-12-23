import { ConflictError, NotFoundError } from '@fitness/common';
import { userProfileRepository, userRepository } from '../repositories/user.repository';

export class UserService {
  private readonly users = userRepository();
  private readonly profiles = userProfileRepository();

  async create(input: { email: string; display_name: string }) {
    const exists = await this.users.findOneBy({ email: input.email });
    if (exists) throw new ConflictError('Email already in use');

    const user = await this.users.save(this.users.create({
      email: input.email,
      display_name: input.display_name,
      height_cm: null,
      weight_kg: null,
      fitness_goal: null,
    }));

    await this.profiles.save(this.profiles.create({
      user,
      user_id: user.id,
      bio: null,
      avatar_url: null,
    }));

    return user;
  }

  async getById(id: number) {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundError('User not found');
    return user;
  }

  async update(id: number, input: object) {
    const user = await this.getById(id);
    Object.assign(user, input);
    return this.users.save(user);
  }

  async getProfile(userId: number) {
    const profile = await this.profiles.findOne({ where: { user_id: userId }, relations: ['user'] });
    if (!profile) throw new NotFoundError('Profile not found');
    return profile;
  }

  async updateProfile(userId: number, input: object) {
    const profile = await this.getProfile(userId);
    Object.assign(profile, input);
    return this.profiles.save(profile);
  }
}
