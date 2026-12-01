import dataSource from '../config/data-source';
import { createEntityController } from '../../../shared/src';

export const EntityController = createEntityController(dataSource);
