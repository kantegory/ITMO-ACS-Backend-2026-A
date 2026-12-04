import { ServiceSettings } from '../../../shared/src';

class ReviewSettings extends ServiceSettings {
    APP_PORT = parseInt(process.env.APP_PORT || '3005', 10);
    DB_NAME = process.env.DB_NAME || 'review_db';
}

export default new ReviewSettings();
