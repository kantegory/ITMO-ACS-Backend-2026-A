import { startServiceApp } from '../../shared/src';
import SETTINGS from './config/settings';
import dataSource from './config/data-source';
import OrdersController from './controllers/orders.controller';
import UserOrdersController from './controllers/user-orders.controller';
import AdminOrdersController from './controllers/admin.controller';
import InternalController from './controllers/internal.controller';

void startServiceApp({
    settings: SETTINGS,
    dataSource,
    controllers: [OrdersController, UserOrdersController, AdminOrdersController],
    internalControllers: [InternalController],
});
