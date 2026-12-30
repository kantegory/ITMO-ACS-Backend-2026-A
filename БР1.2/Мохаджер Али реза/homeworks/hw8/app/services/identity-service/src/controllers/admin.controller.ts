import {
    Body,
    Delete,
    OnUndefined,
    Get,
    NotFoundError,
    Param,
    Patch,
    QueryParam,
    UseBefore,
} from 'routing-controllers';
import { IsIn } from 'class-validator';
import { Type } from 'class-transformer';

import { User } from '../models/user.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    requireAdmin,
} from '../../../shared/src';
import SETTINGS from '../config/settings';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class RoleUpdateDto {
    @IsIn(['ADMIN', 'SELLER', 'CUSTOMER'])
    @Type(() => String)
    role: 'ADMIN' | 'SELLER' | 'CUSTOMER';
}

@EntityController({ baseRoute: '/admin', entity: User })
class AdminController extends BaseController {
    @Get('/users')
    @UseBefore(authMiddleware, requireAdmin)
    async users(@QueryParam('limit') limit = 50, @QueryParam('offset') offset = 0) {
        return await this.repository.find({
            take: limit,
            skip: offset,
            order: { created_at: 'DESC' },
        });
    }

    @Get('/users/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async userById(@Param('id') id: number) {
        const user = await this.repository.findOneBy({ id });
        if (!user) throw new NotFoundError('User not found');
        return user;
    }

    // Without an explicit status, routing-controllers maps void to 404.
    @OnUndefined(204)
    @Delete('/users/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async deleteUser(@Param('id') id: number) {
        const user = await this.repository.findOneBy({ id });
        if (!user) throw new NotFoundError('User not found');
        await this.repository.remove(user);
    }

    @Patch('/users/:id/role')
    @UseBefore(authMiddleware, requireAdmin)
    async updateRole(@Param('id') id: number, @Body({ type: RoleUpdateDto }) body: RoleUpdateDto) {
        const user = await this.repository.findOneBy({ id });
        if (!user) throw new NotFoundError('User not found');
        user.role = body.role;
        return await this.repository.save(user);
    }
}

export default AdminController;
