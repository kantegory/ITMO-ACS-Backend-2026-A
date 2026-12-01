import { env } from 'process';

export class ServiceSettings {
    APP_HOST = env.APP_HOST || '0.0.0.0';
    APP_PORT = parseInt(env.APP_PORT || '3000', 10);
    APP_API_PREFIX = env.APP_API_PREFIX || '/api/v1';
    INTERNAL_API_PREFIX = env.INTERNAL_API_PREFIX || '/internal/v1';

    DB_HOST = env.DB_HOST || 'localhost';
    DB_PORT = parseInt(env.DB_PORT || '15432', 10);
    DB_NAME = env.DB_NAME || 'maindb';
    DB_USER = env.DB_USER || 'postgres';
    DB_PASSWORD = env.DB_PASSWORD || 'postgres';

    JWT_SECRET_KEY = env.JWT_SECRET_KEY || 'secret';
    JWT_ACCESS_TOKEN_LIFETIME = parseInt(env.JWT_ACCESS_TOKEN_LIFETIME || '300', 10);

    SERVICE_KEY = env.SERVICE_KEY || 'dev-service-key';

    RABBITMQ_URL = env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';

    IDENTITY_SERVICE_URL = env.IDENTITY_SERVICE_URL || 'http://localhost:3001';
    CATALOG_SERVICE_URL = env.CATALOG_SERVICE_URL || 'http://localhost:3002';
    CART_SERVICE_URL = env.CART_SERVICE_URL || 'http://localhost:3003';
    ORDER_SERVICE_URL = env.ORDER_SERVICE_URL || 'http://localhost:3004';
    REVIEW_SERVICE_URL = env.REVIEW_SERVICE_URL || 'http://localhost:3005';
}
