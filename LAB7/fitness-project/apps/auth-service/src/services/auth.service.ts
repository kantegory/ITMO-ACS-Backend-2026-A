import { BadRequestError, ConflictError, signAccessToken } from '@fitness/common';
import { AuthUser } from '../entities/auth-user.entity';
import { authUserRepository } from '../repositories/auth-user.repository';
import { UserServiceClient } from '../clients/user-service.client';
import { PasswordService } from './password.service';
import { config } from '../config/config';

export interface AuthResponse {
  token: string;
  user: { id: number; email: string; display_name: string };
}

export class AuthService {
  private readonly users = authUserRepository();
  private readonly userClient = new UserServiceClient();
  private readonly passwordService = new PasswordService();

  async register(input: { email: string; password: string; display_name: string }): Promise<AuthResponse> {
    const exists = await this.users.findOneBy({ email: input.email });
    if (exists) throw new ConflictError('Email already in use');

    const passwordHash = await this.passwordService.hash(input.password);
    const authUser = this.users.create({ email: input.email, passwordHash, userId: null });
    const savedAuthUser = await this.users.save(authUser);

    const publicUser = await this.userClient.createUser({
      email: input.email,
      display_name: input.display_name,
    });

    savedAuthUser.userId = publicUser.id;
    await this.users.save(savedAuthUser);

    const token = signAccessToken({ user: { id: publicUser.id, email: publicUser.email } }, config.jwtSecret, config.jwtLifetime);
    return { token, user: publicUser };
  }

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const authUser = await this.users.findOneBy({ email: input.email });
    if (!authUser) throw new BadRequestError('Invalid email or password');

    const ok = await this.passwordService.compare(input.password, authUser.passwordHash);
    if (!ok) throw new BadRequestError('Invalid email or password');
    if (!authUser.userId) throw new BadRequestError('User profile is not initialized');

    const token = signAccessToken({ user: { id: authUser.userId, email: authUser.email } }, config.jwtSecret, config.jwtLifetime);
    return { token, user: { id: authUser.userId, email: authUser.email, display_name: '' } };
  }
}
