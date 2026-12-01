import { createDataSource } from '../../../shared/src';
import SETTINGS from './settings';
import { Review } from '../models/review.entity';

const dataSource = createDataSource(SETTINGS, [Review]);

export default dataSource;
