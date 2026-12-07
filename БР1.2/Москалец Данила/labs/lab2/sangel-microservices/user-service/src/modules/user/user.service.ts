import { Repository } from 'typeorm';
import { RefreshSession } from '../../entities/refresh-session.entity';
import { User } from '../../entities/user.entity';
import { AppDataSource } from '../../config/database';
import { checkPassword } from '../../utils/check-password';
import { hashPassword } from '../../utils/hash-password';
import { UpdateProfileDto, ChangePasswordDto } from './user.dto';

export class UserService {
  private userRepository: Repository<User>;

  constructor() {
    this.userRepository = AppDataSource.getRepository(User);
  }

  async updateProfile(userId: number, dto: UpdateProfileDto): Promise<User> {
    if (Object.keys(dto).length) await this.userRepository.update(userId, dto);
    return this.getUserById(userId);
  }

  async changePassword(userId: number, dto: ChangePasswordDto): Promise<void> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    
    if (!user) {
      throw new Error('User not found');
    }

    const isPasswordValid = await checkPassword(dto.old_password, user.password);
    if (!isPasswordValid) {
      throw new Error('Current password is incorrect');
    }

    const newPassword = await hashPassword(dto.new_password);
    await AppDataSource.transaction(async (manager) => {
      const updated = await manager.update(User, { id: userId, password: user.password }, {
        password: newPassword,
        token_version: () => 'token_version + 1',
      });
      if (!updated.affected) throw new Error('Current password is incorrect');
      await manager.delete(RefreshSession, { user_id: userId });
    });
  }

  async getUserById(userId: number): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    
    if (!user) {
      throw new Error('User not found');
    }
    
    return user;
  }
}