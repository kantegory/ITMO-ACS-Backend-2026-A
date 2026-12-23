import 'dotenv/config';
import { getEnv, getNumberEnv } from '@fitness/common';

export const config = {
  port: getNumberEnv('PORT', 3002),
  jwtSecret: getEnv('JWT_SECRET_KEY', 'dev_secret'),
  db: {
    host: getEnv('DB_HOST', 'localhost'),
    port: getNumberEnv('DB_PORT', 5434),
    username: getEnv('DB_USER', 'fitness'),
    password: getEnv('DB_PASSWORD', 'fitness'),
    database: getEnv('DB_NAME', 'user_db'),
  },
};
