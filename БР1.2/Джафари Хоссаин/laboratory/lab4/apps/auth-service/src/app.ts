import express from 'express';
import cors from 'cors';
import { errorHandler } from '@fitness/common';
import { authRouter } from './controllers/auth.controller';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'auth-service' }));
  app.use('/api/v1', authRouter());

  app.use(errorHandler);
  return app;
}
