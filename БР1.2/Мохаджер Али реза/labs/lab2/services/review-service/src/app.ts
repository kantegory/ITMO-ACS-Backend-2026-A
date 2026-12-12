import { startServiceApp } from '../../shared/src';
import SETTINGS from './config/settings';
import dataSource from './config/data-source';
import ReviewsController from './controllers/reviews.controller';
import UserReviewsController from './controllers/user-reviews.controller';
import InternalController from './controllers/internal.controller';

void startServiceApp({
    settings: SETTINGS,
    dataSource,
    controllers: [ReviewsController, UserReviewsController],
    internalControllers: [InternalController],
});
