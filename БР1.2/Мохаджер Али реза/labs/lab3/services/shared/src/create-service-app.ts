import 'reflect-metadata';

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

    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: settings.DB_NAME });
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

    await dataSource.initialize();
    if (onReady) await onReady();

    app.listen(settings.APP_PORT, settings.APP_HOST, () => {
        console.log(
            `Service [${settings.DB_NAME}] on http://${settings.APP_HOST}:${settings.APP_PORT}`,
        );
    });
}
