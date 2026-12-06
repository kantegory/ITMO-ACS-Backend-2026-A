import { Request, Response, NextFunction } from 'express';
import axios from 'axios';
import { settings } from '../config/settings';
import { errorResponse } from '../common/dto';

export interface AuthRequest extends Request {
  user?: {
    userId: number;
    email: string;
    role: string;
  };
}

export async function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const match = req.headers.authorization?.match(/^Bearer (\S+)$/i);
  if (!match) return res.status(401).json(errorResponse(401, 'No token provided'));

  try {
    const response = await axios.post(`${settings.userServiceUrl}/internal/validate`, { token: match[1] }, { timeout: 3000 });
    req.user = response.data;
    next();
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      return res.status(401).json(errorResponse(401, 'Invalid or expired token'));
    }
    return res.status(502).json(errorResponse(502, 'User Service unavailable'));
  }
}

export function roleMiddleware(allowedRoles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json(errorResponse(401, 'Unauthorized'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json(errorResponse(403, 'Forbidden: Insufficient permissions'));
    }

    next();
  };
}