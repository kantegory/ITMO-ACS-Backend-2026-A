import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const services = [
    { name: 'identity', file: 'services/identity-service/src/app.ts', port: 3001 },
    { name: 'catalog', file: 'services/catalog-service/src/app.ts', port: 3002 },
    { name: 'cart', file: 'services/cart-service/src/app.ts', port: 3003 },
    { name: 'order', file: 'services/order-service/src/app.ts', port: 3004 },
    { name: 'review', file: 'services/review-service/src/app.ts', port: 3005 },
];

const env = {
    ...process.env,
    DB_HOST: process.env.DB_HOST || 'localhost',
    DB_PORT: process.env.DB_PORT || '15432',
    DB_USER: process.env.DB_USER || 'postgres',
    DB_PASSWORD: process.env.DB_PASSWORD || 'postgres',
    JWT_SECRET_KEY: process.env.JWT_SECRET_KEY || 'secret',
    SERVICE_KEY: process.env.SERVICE_KEY || 'dev-service-key',
    RABBITMQ_URL:
        process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672',
    IDENTITY_SERVICE_URL: 'http://localhost:3001',
    CATALOG_SERVICE_URL: 'http://localhost:3002',
    CART_SERVICE_URL: 'http://localhost:3003',
    ORDER_SERVICE_URL: 'http://localhost:3004',
    REVIEW_SERVICE_URL: 'http://localhost:3005',
    INIT_ADMIN: process.env.INIT_ADMIN || 'true',
    INIT_ADMIN_EMAIL: process.env.INIT_ADMIN_EMAIL || 'admin@carpetshop.local',
    INIT_ADMIN_PASSWORD: process.env.INIT_ADMIN_PASSWORD || 'Admin12345!',
};

const dbNames = {
    identity: 'identity_db',
    catalog: 'catalog_db',
    cart: 'cart_db',
    order: 'order_db',
    review: 'review_db',
};

for (const svc of services) {
    const childEnv = {
        ...env,
        APP_PORT: String(svc.port),
        ...(dbNames[svc.name] ? { DB_NAME: dbNames[svc.name] } : {}),
    };

    const child = spawn('npx', ['tsx', '--watch', svc.file], {
        cwd: root,
        env: childEnv,
        stdio: 'inherit',
        shell: true,
    });

    child.on('error', (err) => {
        console.error(`[${svc.name}] failed:`, err);
    });
}

console.log(
    'Started microservices on ports 3001-3005.\n' +
        'API Gateway (nginx) и RabbitMQ запускаются через Docker:\n' +
        '  docker compose up api-gateway rabbitmq db -d',
);
