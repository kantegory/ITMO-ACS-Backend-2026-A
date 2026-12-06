import 'reflect-metadata';
import { app } from './app';
import { AppDataSource } from './config/database';
import { settings } from './config/settings';
import { startUserConsumer } from './consumers/company.consumer';
import { setupExchanges, startOutbox } from 'event-bus';

async function bootstrap() {
  try {
    await AppDataSource.initialize();
    console.log('User Service: Database connected');

    await setupExchanges();
    await startOutbox(AppDataSource);
    await startUserConsumer();
    console.log('User Service: RabbitMQ connected');

    app.listen(settings.port, () => {
      console.log(`User Service running on http://localhost:${settings.port}`);
      console.log(`   Health: http://localhost:${settings.port}/health`);
      console.log(`   API: http://localhost:${settings.port}/api/v1`);
    });
  } catch (error) {
    console.error('User Service failed to start:', error);
    process.exit(1);
  }
}

bootstrap();