import { createDataSource } from '../../../shared/src';
import SETTINGS from './settings';
import { Cart } from '../models/cart.entity';
import { CartItem } from '../models/cart-item.entity';

const dataSource = createDataSource(SETTINGS, [Cart, CartItem]);

export default dataSource;
