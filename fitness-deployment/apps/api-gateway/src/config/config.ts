import 'dotenv/config';
import { getEnv, getNumberEnv } from '@fitness/common';

export const config = {
  port: getNumberEnv('PORT', 8080),
  authServiceUrl: getEnv('AUTH_SERVICE_URL', 'http://localhost:3001'),
  userServiceUrl: getEnv('USER_SERVICE_URL', 'http://localhost:3002'),
};
