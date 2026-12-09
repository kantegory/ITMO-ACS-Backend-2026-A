import jwt, { type SignOptions } from 'jsonwebtoken';
import { UnauthorizedError } from '../errors/http-error';

export interface JwtUserPayload {
  user: { id: number; email?: string };
}

export function signAccessToken(
  payload: JwtUserPayload,
  secret: string,
  expiresIn: string,
): string {
  return jwt.sign(payload, secret, { expiresIn: expiresIn as SignOptions['expiresIn'] });
}

export function verifyAccessToken(token: string, secret: string): JwtUserPayload {
  try {
    return jwt.verify(token, secret) as JwtUserPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }
}
