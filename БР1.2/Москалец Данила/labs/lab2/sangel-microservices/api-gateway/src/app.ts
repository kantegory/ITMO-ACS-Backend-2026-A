import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import routes from './routes/proxy.routes';
import docsRoutes from './routes/docs.routes';
import { settings } from './config/settings';
import { loggerMiddleware } from './middleware/logger.middleware';
import { errorHandler, notFoundHandler } from './middleware/error.middleware';

export const app = express();

app.use(helmet());
app.use(cors());
app.use(loggerMiddleware);

app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'api-gateway', 
    timestamp: new Date().toISOString(),
    services: settings.services,
  });
});

app.use('/api-docs', docsRoutes);
app.use(routes);

app.use(notFoundHandler);
app.use(errorHandler);
