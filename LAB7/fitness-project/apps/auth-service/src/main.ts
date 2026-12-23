import 'reflect-metadata';
import { logger } from '@fitness/common';
import { config } from './config/config';
import { AuthDataSource } from './database/data-source';
import { createApp } from './app';

async function bootstrap() {
  await AuthDataSource.initialize();
  await AuthDataSource.runMigrations();
  const app = createApp();
  app.listen(config.port, () => logger.info('Auth Service started', { port: config.port }));
}

bootstrap().catch((error) => {
  logger.error('Auth Service failed to start', error);
  process.exit(1);
});
