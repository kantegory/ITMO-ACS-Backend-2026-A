import dotenv from 'dotenv';

dotenv.config();

export const settings = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '8001', 10),
  isDev: process.env.NODE_ENV === 'development',

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5434', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    name: process.env.DB_NAME || 'user_db',
  },

  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET!,
    refreshSecret: process.env.JWT_REFRESH_SECRET!,
    accessExpiresIn: parseInt(process.env.JWT_ACCESS_EXPIRES_IN || '900', 10),
    refreshExpiresIn: parseInt(process.env.JWT_REFRESH_EXPIRES_IN || '2592000', 10),
  },

  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS || '10', 10),
};
if (!settings.jwt.accessSecret || !settings.jwt.refreshSecret ||
    settings.jwt.accessSecret === settings.jwt.refreshSecret) {
  throw new Error('Set distinct JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values');
}
