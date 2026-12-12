import { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../errors/http-error';
import { verifyAccessToken, JwtUserPayload } from './jwt';

declare global {
  namespace Express {
    interface Request {
      auth?: JwtUserPayload;
    }
  }
}

export function authMiddleware(secret: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const header = req.header('Authorization');
    if (!header?.startsWith('Bearer ')) {
      return next(new UnauthorizedError('Unauthorized: no token provided'));
    }

    const token = header.replace('Bearer ', '').trim();
    try {
      req.auth = verifyAccessToken(token, secret);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
