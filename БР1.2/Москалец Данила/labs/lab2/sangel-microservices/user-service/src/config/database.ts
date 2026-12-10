import { DataSource } from 'typeorm';
import { settings } from './settings';
import { RefreshSession } from '../entities/refresh-session.entity';
import { User } from '../entities/user.entity';

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: settings.db.host,
  port: settings.db.port,
  username: settings.db.user,
  password: settings.db.password,
  database: settings.db.name,
  synchronize: true,
  logging: settings.isDev,
  entities: [User, RefreshSession],
});