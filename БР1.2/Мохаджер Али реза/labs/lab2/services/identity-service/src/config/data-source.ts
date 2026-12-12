import { createDataSource } from '../../../shared/src';
import SETTINGS from './settings';
import { User } from '../models/user.entity';
import { UserSubscriber } from '../models/user.subscriber';

const dataSource = createDataSource(SETTINGS, [User], [UserSubscriber]);

export default dataSource;
