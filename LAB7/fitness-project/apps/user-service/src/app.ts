import express from 'express';
import cors from 'cors';
import { errorHandler } from '@fitness/common';
import { usersRouter } from './controllers/users.controller';
import { internalUsersRouter } from './controllers/internal-users.controller';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'user-service' }));
  app.use('/api/v1', usersRouter());
  app.use(internalUsersRouter());

  app.use(errorHandler);
  return app;
}
