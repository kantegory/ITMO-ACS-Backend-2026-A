import { DataSource, DataSourceOptions } from 'typeorm';
import { ServiceSettings } from './config/service-settings';

export function createDataSource(
    settings: ServiceSettings,
    entities: DataSourceOptions['entities'],
    subscribers?: DataSourceOptions['subscribers'],
): DataSource {
    return new DataSource({
        type: 'postgres',
        host: settings.DB_HOST,
        port: settings.DB_PORT,
        username: settings.DB_USER,
        password: settings.DB_PASSWORD,
        database: settings.DB_NAME,
        entities,
        subscribers: subscribers ?? [],
        logging: false,
        synchronize: true,
    });
}
