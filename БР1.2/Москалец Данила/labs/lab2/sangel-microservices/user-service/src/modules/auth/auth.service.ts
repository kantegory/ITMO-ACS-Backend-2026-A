import { createHash } from 'node:crypto';
import { EntityManager, LessThanOrEqual } from 'typeorm';
import { User, UserRole } from '../../entities/user.entity';
import { RefreshSession } from '../../entities/refresh-session.entity';
import { AppDataSource } from '../../config/database';
import { settings } from '../../config/settings';
import { hashPassword } from '../../utils/hash-password';
import { checkPassword } from '../../utils/check-password';
import { generateAccessToken, generateRefreshToken, JwtPayload, verifyAccessToken, verifyRefreshToken } from '../../utils/jwt';
import { RegisterDto, LoginDto, TokenPairResponse, UserResponse } from './auth.dto';
import { queueUserRegistered } from '../../events/user.publisher';

export function toUserResponse(user: User): UserResponse {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    first_name: user.first_name,
    last_name: user.last_name,
    middle_name: user.middle_name,
    is_verified: user.is_verified,
    created_at: user.created_at,
  };
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export class AuthService {
  private userRepository = AppDataSource.getRepository(User);

  private async issueTokens(user: User, manager: EntityManager): Promise<TokenPairResponse> {
    const payload: JwtPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
      version: user.token_version,
    };
    const refreshToken = generateRefreshToken(payload);
    await manager.insert(RefreshSession, {
      user_id: user.id,
      token_hash: tokenHash(refreshToken),
      expires_at: new Date(Date.now() + settings.jwt.refreshExpiresIn * 1000),
    });
    return {
      access_token: generateAccessToken(payload),
      refresh_token: refreshToken,
      expires_in: settings.jwt.accessExpiresIn,
    };
  }

  async register(dto: RegisterDto): Promise<UserResponse> {
    const password = await hashPassword(dto.password);
    return AppDataSource.transaction(async (transaction) => {
      const user = await transaction.save(User, {
        ...dto,
        password,
        middle_name: dto.middle_name ?? null,
        role: UserRole.USER,
      });
      const response = toUserResponse(user);
      await queueUserRegistered(transaction, response);
      return response;
    });
  }

  async login(dto: LoginDto): Promise<{ user: UserResponse; tokens: TokenPairResponse }> {
    const user = await this.userRepository.findOneBy({ email: dto.email });
    if (!user || !await checkPassword(dto.password, user.password)) {
      throw new Error('Invalid email or password');
    }

    return AppDataSource.transaction(async (manager) => {
      const current = await manager.findOne(User, { where: { id: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!current || current.password !== user.password) {
        throw new Error('Invalid email or password');
      }

      await manager.delete(RefreshSession, { user_id: user.id, expires_at: LessThanOrEqual(new Date()) });
      return { user: toUserResponse(current), tokens: await this.issueTokens(current, manager) };
    });
  }

  async refreshToken(refreshToken: string): Promise<TokenPairResponse> {
    const payload = verifyRefreshToken(refreshToken);
    if (!payload) throw new Error('Invalid or expired refresh token');

    return AppDataSource.transaction(async (manager) => {
      const user = await manager.findOne(User, { where: { id: payload.userId }, lock: { mode: 'pessimistic_write' } });
      if (!user) throw new Error('Invalid or expired refresh token');

      const deleted = await manager.delete(RefreshSession, { token_hash: tokenHash(refreshToken), user_id: user.id });
      if (!deleted.affected) throw new Error('Invalid or expired refresh token');
      return this.issueTokens(user, manager);
    });
  }

  async logout(refreshToken: string): Promise<void> {
    await AppDataSource.getRepository(RefreshSession).delete({ token_hash: tokenHash(refreshToken) });
  }

  async getCurrentUser(userId: number): Promise<UserResponse> {
    const user = await this.userRepository.findOneBy({ id: userId });
    if (!user) throw new Error('User not found');
    return toUserResponse(user);
  }

  async validateToken(token: string): Promise<JwtPayload | null> {
    const payload = verifyAccessToken(token);
    if (!payload) return null;
    const user = await this.userRepository.findOneBy({ id: payload.userId });
    if (!user || (payload.version ?? 0) !== user.token_version) return null;
    return { userId: user.id, email: user.email, role: user.role };
  }
}
