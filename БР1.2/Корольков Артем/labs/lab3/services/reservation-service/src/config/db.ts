import path from 'path';
import { Sequelize } from 'sequelize';

const url = process.env.DATABASE_URL;

const sequelize = url
  ? new Sequelize(url, { dialect: 'postgres', logging: false })
  : new Sequelize({
      dialect: 'sqlite',
      storage: path.join(__dirname, '../../../data/reservation.sqlite'),
      logging: false
    });

export default sequelize;
