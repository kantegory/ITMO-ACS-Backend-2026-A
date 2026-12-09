import 'reflect-metadata';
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
  synchronize: false,
});
