import express from 'express';
import cors from 'cors';
import proxy from 'express-http-proxy';
import { config } from './config/config';

export function createApp() {
  const app = express();
  app.use(cors());

  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'api-gateway' }));

  app.use('/api/v1/auth', proxy(config.authServiceUrl, {
    proxyReqPathResolver: (req) => `/api/v1/auth${req.url}`,
  }));

  app.use('/api/v1/users', proxy(config.userServiceUrl, {
    proxyReqPathResolver: (req) => `/api/v1/users${req.url}`,
  }));

  app.use('/api/v1/me', proxy(config.userServiceUrl, {
    proxyReqPathResolver: (req) => `/api/v1/me${req.url}`,
  }));

  return app;
}
