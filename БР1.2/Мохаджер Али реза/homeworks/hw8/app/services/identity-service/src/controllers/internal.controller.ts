import { Get, Head, OnUndefined, NotFoundError, Param, UseBefore } from 'routing-controllers';
import { JsonController } from 'routing-controllers';

import dataSource from '../config/data-source';
import { User } from '../models/user.entity';
import SETTINGS from '../config/settings';
import { createServiceKeyMiddleware } from '../../../shared/src';

const serviceKey = createServiceKeyMiddleware(SETTINGS.SERVICE_KEY);

@JsonController()
class InternalController {
    @Get('/users/:userId')
    @UseBefore(serviceKey)
    async getUser(@Param('userId') userId: number) {
        const user = await dataSource.getRepository(User).findOneBy({ id: userId });
        if (!user) throw new NotFoundError('User not found');
        return user;
    }

    @OnUndefined(200)
    @Head('/users/:userId/exists')
    @UseBefore(serviceKey)
    async userExists(@Param('userId') userId: number) {
        const user = await dataSource.getRepository(User).findOneBy({ id: userId });
        if (!user) throw new NotFoundError('User not found');
    }
}

export default InternalController;
