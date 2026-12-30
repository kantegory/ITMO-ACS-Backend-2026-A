import { startServiceApp } from '../../shared/src';
import SETTINGS from './config/settings';
import dataSource from './config/data-source';
import CategoriesController from './controllers/categories.controller';
import CarpetsController from './controllers/carpets.controller';
import CarpetImagesController from './controllers/carpet-images.controller';
import InternalController from './controllers/internal.controller';

void startServiceApp({
    settings: SETTINGS,
    dataSource,
    controllers: [CategoriesController, CarpetsController, CarpetImagesController],
    internalControllers: [InternalController],
});
