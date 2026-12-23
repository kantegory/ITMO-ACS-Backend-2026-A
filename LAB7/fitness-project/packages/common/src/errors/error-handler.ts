import { ErrorRequestHandler } from 'express';
import { HttpError } from './http-error';
import { logger } from '../logger/logger';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.statusCode).json({
      message: err.message,
      details: err.details,
      path: req.path,
    });
  }

  logger.error('Unhandled error', { message: err?.message, stack: err?.stack, path: req.path });
  return res.status(500).json({ message: 'Internal server error', path: req.path });
};
