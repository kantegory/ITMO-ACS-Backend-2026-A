import { ServiceSettings } from '../../../shared/src';

class CatalogSettings extends ServiceSettings {
    APP_PORT = parseInt(process.env.APP_PORT || '3002', 10);
    DB_NAME = process.env.DB_NAME || 'catalog_db';
}

export default new CatalogSettings();
