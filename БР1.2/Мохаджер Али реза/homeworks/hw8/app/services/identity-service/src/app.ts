// CI/CD deploy test
import { startServiceApp } from '../../shared/src';
import SETTINGS from './config/settings';
import dataSource from './config/data-source';
import { ensureAdminUser } from './bootstrap/ensure-admin';
import AuthController from './controllers/auth.controller';
import UserController from './controllers/user.controller';
import AdminController from './controllers/admin.controller';
import InternalController from './controllers/internal.controller';

void startServiceApp({
    settings: SETTINGS,
    dataSource,
    controllers: [AuthController, UserController, AdminController],
    internalControllers: [InternalController],
    onReady: () => ensureAdminUser(dataSource),
});
