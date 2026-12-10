import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { isAxiosError } from 'axios';
import { errorResponse } from '../common/dto';

export function errorHandler(error: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    const details = Object.fromEntries(error.issues.map((issue) => [issue.path.join('.'), issue.message]));
    return res.status(400).json(errorResponse(400, 'Validation failed', details));
  }

  if (isAxiosError(error)) {
    const upstreamStatus = error.response?.status;
    const upstreamError = error.response?.data?.error;
    if (upstreamStatus && upstreamStatus >= 400 && upstreamStatus < 500 && typeof upstreamError?.message === 'string') {
      return res.status(upstreamStatus).json(errorResponse(upstreamStatus, upstreamError.message, upstreamError.details));
    }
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
