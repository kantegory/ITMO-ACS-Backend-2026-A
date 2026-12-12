import 'dotenv/config';
import { getEnv, getNumberEnv } from '@fitness/common';

export const config = {
  port: getNumberEnv('PORT', 3001),
  jwtSecret: getEnv('JWT_SECRET_KEY', 'dev_secret'),
  jwtLifetime: getEnv('JWT_ACCESS_TOKEN_LIFETIME', '1h'),
  userServiceUrl: getEnv('USER_SERVICE_URL', 'http://localhost:3002'),
  db: {
    host: getEnv('DB_HOST', 'localhost'),
    port: getNumberEnv('DB_PORT', 5433),
    username: getEnv('DB_USER', 'fitness'),
    password: getEnv('DB_PASSWORD', 'fitness'),
    database: getEnv('DB_NAME', 'auth_db'),
  },
};
