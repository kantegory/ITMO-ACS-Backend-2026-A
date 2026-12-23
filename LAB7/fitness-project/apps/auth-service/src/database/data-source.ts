import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { config } from '../config/config';
import { AuthUser } from '../entities/auth-user.entity';

export const AuthDataSource = new DataSource({
  type: 'postgres',
  host: config.db.host,
  port: config.db.port,
  username: config.db.username,
  password: config.db.password,
  database: config.db.database,
  entities: [AuthUser],
  migrations: [__dirname + '/../migrations/*.{ts,js}'],
  ssl: process.env.DB_SSL_CA_FILE
    ? { ca: readFileSync(process.env.DB_SSL_CA_FILE, 'utf8'), rejectUnauthorized: true }
    : undefined,
  synchronize: false,
});
