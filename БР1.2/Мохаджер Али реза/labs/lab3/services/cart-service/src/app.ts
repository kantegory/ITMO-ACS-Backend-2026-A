import { startServiceApp } from '../../shared/src';
import SETTINGS from './config/settings';
import dataSource from './config/data-source';
import CartController from './controllers/cart.controller';
import InternalController from './controllers/internal.controller';
import { startOrderConsumer } from './events/order-consumer';

void startServiceApp({
    settings: SETTINGS,
    dataSource,
    controllers: [CartController],
    internalControllers: [InternalController],
    // Подписку на RabbitMQ запускаем в фоне, чтобы не блокировать старт HTTP.
    onReady: async () => {
        void startOrderConsumer();
    },
});
