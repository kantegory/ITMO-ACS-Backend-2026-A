import 'reflect-metadata';
import { logger } from '@fitness/common';
import { config } from './config/config';
import { UserDataSource } from './database/data-source';
import { createApp } from './app';

async function bootstrap() {
  await UserDataSource.initialize();
  await UserDataSource.runMigrations();
  const app = createApp();
  app.listen(config.port, () => logger.info('User Service started', { port: config.port }));
}

bootstrap().catch((error) => {
  logger.error('User Service failed to start', error);
  process.exit(1);
});
