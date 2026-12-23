import { logger } from '@fitness/common';
import { config } from './config/config';
import { createApp } from './app';

const app = createApp();
app.listen(config.port, () => logger.info('API Gateway started', { port: config.port }));
