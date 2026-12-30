import { ServiceSettings } from '../../../shared/src';

class CartSettings extends ServiceSettings {
    APP_PORT = parseInt(process.env.APP_PORT || '3003', 10);
    DB_NAME = process.env.DB_NAME || 'cart_db';
}

export default new CartSettings();
