import { createDataSource } from '../../../shared/src';
import SETTINGS from './settings';
import { Category } from '../models/category.entity';
import { Carpet } from '../models/carpet.entity';
import { CarpetImage } from '../models/carpet-image.entity';
import { InventoryReservation } from '../models/inventory-reservation.entity';

const dataSource = createDataSource(SETTINGS, [
    Category,
    Carpet,
    CarpetImage,
    InventoryReservation,
]);

export default dataSource;
