import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { isAxiosError } from 'axios';
import { QueryFailedError } from 'typeorm';
import { errorResponse } from '../common/dto';

export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    const details = Object.fromEntries(error.issues.map((issue) => [issue.path.join('.'), issue.message]));
    return res.status(400).json(errorResponse(400, 'Validation failed', details));
  }

  if (error instanceof QueryFailedError) {
    if (error.driverError.code === '23505') {
      return res.status(409).json(errorResponse(409, 'Duplicate entry'));
    }
    if (error.driverError.code === '23503') {
      return res.status(409).json(errorResponse(409, 'Related record changed'));
    }
  }
  if (isAxiosError(error)) {
    console.error('Upstream error:', error.message);
    return res.status(502).json(errorResponse(502, 'Upstream service unavailable'));
  }
  const status = (error as { statusCode?: number } | null)?.statusCode;
  if (status && status >= 400 && status < 500 && error instanceof Error) {
    return res.status(status).json(errorResponse(status, error.message));
  }

  console.error(error instanceof Error ? error.message : 'Unexpected error');
  return res.status(500).json(errorResponse(500, 'Internal server error'));
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json(errorResponse(404, `Route ${req.method} ${req.path} not found`));
}
