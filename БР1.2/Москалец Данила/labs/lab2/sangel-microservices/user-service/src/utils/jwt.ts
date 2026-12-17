import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { settings } from '../config/settings';

export interface JwtPayload {
  userId: number;
  email: string;
  role: string;
  version?: number;
}

export function generateAccessToken(payload: JwtPayload): string {
  return jwt.sign(payload, settings.jwt.accessSecret, {
    expiresIn: settings.jwt.accessExpiresIn,
  });
}

export function generateRefreshToken(payload: JwtPayload): string {
  return jwt.sign(payload, settings.jwt.refreshSecret, {
    expiresIn: settings.jwt.refreshExpiresIn,
    jwtid: randomUUID(),
  });
}

function verifyToken(token: string, secret: string): JwtPayload | null {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !Number.isInteger(payload.userId) || payload.userId <= 0 ||
        typeof payload.email !== 'string' || typeof payload.role !== 'string') {
      return null;
    }
    return payload as JwtPayload;
  } catch {
    return null;
  }
}

export function verifyAccessToken(token: string): JwtPayload | null {
  return verifyToken(token, settings.jwt.accessSecret);
}

export function verifyRefreshToken(token: string): JwtPayload | null {
  return verifyToken(token, settings.jwt.refreshSecret);
}
