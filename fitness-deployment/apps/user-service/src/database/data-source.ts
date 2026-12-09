import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from '../config/config';
import { User } from '../entities/user.entity';
import { UserProfile } from '../entities/user-profile.entity';

export const UserDataSource = new DataSource({
  type: 'postgres',
  host: config.db.host,
  port: config.db.port,
  username: config.db.username,
  password: config.db.password,
  database: config.db.database,
  entities: [User, UserProfile],
  migrations: [__dirname + '/../migrations/*.{ts,js}'],
  synchronize: false,
});
