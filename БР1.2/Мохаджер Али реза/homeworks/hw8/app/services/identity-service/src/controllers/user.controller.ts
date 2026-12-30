import { Body, NotFoundError, Delete, OnUndefined, Get, Patch, Req, UseBefore } from 'routing-controllers';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { Type } from 'class-transformer';

import { User } from '../models/user.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    RequestWithUser,
} from '../../../shared/src';
import SETTINGS from '../config/settings';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class UserUpdateDto {
    @IsOptional() @IsString() @Type(() => String) first_name?: string;
    @IsOptional() @IsString() @Type(() => String) last_name?: string;
    @IsOptional() @IsString() @Type(() => String) phone?: string;
    @IsOptional() @IsString() @MinLength(8) @Type(() => String) password?: string;
}

@EntityController({ baseRoute: '/users', entity: User })
class UserController extends BaseController {
    @Get('/me')
    @UseBefore(authMiddleware)
    async me(@Req() request: RequestWithUser) {
        return await this.repository.findOneBy({ id: request.user.id });
    }

    @Patch('/me')
    @UseBefore(authMiddleware)
    async updateMe(
        @Req() request: RequestWithUser,
        @Body({ type: UserUpdateDto }) dto: UserUpdateDto,
    ) {
        const me = await this.repository.findOneBy({ id: request.user.id });
        if (!me) return null;

        Object.assign(me, {
            ...(dto.first_name !== undefined ? { first_name: dto.first_name } : {}),
            ...(dto.last_name !== undefined ? { last_name: dto.last_name } : {}),
            ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
            ...(dto.password !== undefined ? { password: dto.password } : {}),
        });

        return await this.repository.save(me);
    }

    @OnUndefined(204)
    @Delete('/me')
    @UseBefore(authMiddleware)
    async deleteMe(@Req() request: RequestWithUser) {
        const me = await this.repository.findOneBy({ id: request.user.id });
        if (!me) throw new NotFoundError('User not found');
        await this.repository.remove(me);
    }
}

export default UserController;
