import 'reflect-metadata';
const { capture } = require('/opt/lab6-sentry/report.cjs');
import { registerMetrics } from './metrics';

import express from 'express';
import cors from 'cors';
import { DataSource } from 'typeorm';
import { useExpressServer } from 'routing-controllers';
import { ServiceSettings } from './config/service-settings';

export interface ServiceAppOptions {
    settings: ServiceSettings;
    dataSource: DataSource;
    controllers: Function[];
    internalControllers?: Function[];
    onReady?: () => Promise<void>;
}

export async function startServiceApp(options: ServiceAppOptions): Promise<void> {
    const { settings, dataSource, controllers, internalControllers = [], onReady } =
        options;

    let app = express();
    app.use(cors());
    app.use(express.json());

    registerMetrics(app);

    app.get('/health', async (_req, res) => {
        try {
            await dataSource.query('SELECT 1');
            res.json({ status: 'ok', service: settings.DB_NAME, database: 'up' });
        } catch (err) {
            capture(err);
            res.status(503).json({ status: 'error', service: settings.DB_NAME, database: 'down' });
        }
    });

    const publicOptions = {
        routePrefix: settings.APP_API_PREFIX,
        controllers,
        validation: true,
        classTransformer: true,
        defaultErrorHandler: true,
    };

    const internalOptions = {
        routePrefix: settings.INTERNAL_API_PREFIX,
        controllers: internalControllers,
        validation: true,
        classTransformer: true,
        defaultErrorHandler: true,
    };

    app = useExpressServer(app, publicOptions);
    if (internalControllers.length > 0) {
        app = useExpressServer(app, internalOptions);
    }

    app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
        if ((err?.httpCode || err?.status || (res.headersSent ? res.statusCode : 500)) >= 500) capture(err);
        next(err);
    });
    await dataSource.initialize();
    if (onReady) await onReady();

    app.listen(settings.APP_PORT, settings.APP_HOST, () => {
        console.log(
            `Service [${settings.DB_NAME}] on http://${settings.APP_HOST}:${settings.APP_PORT}`,
        );
    });
}
