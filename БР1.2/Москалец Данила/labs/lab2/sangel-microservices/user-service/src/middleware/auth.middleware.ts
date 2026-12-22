import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../modules/auth/auth.service';
import { errorResponse } from '../common/dto';
import { JwtPayload } from '../utils/jwt';

export interface AuthRequest extends Request {
  user?: JwtPayload;
}

const auth = new AuthService();

export async function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const match = req.headers.authorization?.match(/^Bearer (\S+)$/i);
  if (!match) return res.status(401).json(errorResponse(401, 'No token provided'));

  try {
    const user = await auth.validateToken(match[1]);
    if (!user) return res.status(401).json(errorResponse(401, 'Invalid or expired token'));
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
