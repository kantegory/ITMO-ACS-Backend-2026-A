import { EntityTarget, ObjectLiteral, Repository, DataSource } from 'typeorm';
import { JsonController } from 'routing-controllers';
import { ControllerOptions } from 'routing-controllers/types/decorator-options/ControllerOptions';

interface EntityControllerOptions {
    baseRoute?: string;
    controllerOptions?: ControllerOptions;
    entity?: EntityTarget<ObjectLiteral>;
}

type Constructor = { new (...args: any[]): any };

export function createEntityController(dataSource: DataSource) {
    return function EntityController(options: EntityControllerOptions = {}) {
        const { baseRoute, controllerOptions, entity } = options;

        return function (target: Constructor): Constructor {
            JsonController(baseRoute, controllerOptions)(target);

            if (entity) {
                Object.defineProperty(target.prototype, 'repository', {
                    get(): Repository<ObjectLiteral> {
                        return dataSource.getRepository(entity);
                    },
                    configurable: true,
                });
            }

            return target as Constructor;
        };
    };
}
