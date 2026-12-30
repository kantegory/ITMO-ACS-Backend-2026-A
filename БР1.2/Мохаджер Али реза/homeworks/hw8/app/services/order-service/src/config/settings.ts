import { ServiceSettings } from '../../../shared/src';

class OrderSettings extends ServiceSettings {
    APP_PORT = parseInt(process.env.APP_PORT || '3004', 10);
    DB_NAME = process.env.DB_NAME || 'order_db';
}

export default new OrderSettings();
