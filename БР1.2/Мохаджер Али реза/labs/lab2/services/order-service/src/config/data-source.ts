import { createDataSource } from '../../../shared/src';
import SETTINGS from './settings';
import { Order } from '../models/order.entity';
import { OrderItem } from '../models/order-item.entity';

const dataSource = createDataSource(SETTINGS, [Order, OrderItem]);

export default dataSource;
