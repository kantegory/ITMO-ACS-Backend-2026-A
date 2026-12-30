import { ServiceSettings } from '../../../shared/src';

class IdentitySettings extends ServiceSettings {
    APP_PORT = parseInt(process.env.APP_PORT || '3001', 10);
    DB_NAME = process.env.DB_NAME || 'identity_db';

    INIT_ADMIN = (process.env.INIT_ADMIN || '').toLowerCase() === 'true';
    INIT_ADMIN_EMAIL = process.env.INIT_ADMIN_EMAIL;
    INIT_ADMIN_PASSWORD = process.env.INIT_ADMIN_PASSWORD;
    INIT_ADMIN_FIRST_NAME = process.env.INIT_ADMIN_FIRST_NAME || 'Admin';
    INIT_ADMIN_LAST_NAME = process.env.INIT_ADMIN_LAST_NAME || 'User';
}

export default new IdentitySettings();
