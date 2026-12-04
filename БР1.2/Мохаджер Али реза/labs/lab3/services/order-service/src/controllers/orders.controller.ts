import {
    BadRequestError,
    Body,
    Get,
    NotFoundError,
    Param,
    Post,
    Req,
    UseBefore,
} from 'routing-controllers';
import { IsString } from 'class-validator';
import { Type } from 'class-transformer';

import dataSource from '../config/data-source';
import { Order } from '../models/order.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    RequestWithUser,
    assertAdminOrOwner,
} from '../../../shared/src';
import SETTINGS from '../config/settings';
import { checkout, enrichOrder, cancelOrder } from '../services/checkout.service';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class OrderCreateDto {
    @IsString() @Type(() => String) address: string;
}

@EntityController({ baseRoute: '/orders', entity: Order })
export default class OrdersController extends BaseController {
    @Post('')
    @UseBefore(authMiddleware)
    async create(
        @Req() request: RequestWithUser,
        @Body({ type: OrderCreateDto }) dto: OrderCreateDto,
    ) {
        return await checkout(request.user.id, dto.address);
    }

    @Get('/:id')
    @UseBefore(authMiddleware)
    async getById(@Req() request: RequestWithUser, @Param('id') id: number) {
        const order = await dataSource.getRepository(Order).findOne({
            where: { id },
            relations: { items: true },
        });
        if (!order) throw new NotFoundError('Order not found');

        assertAdminOrOwner({
            requesterUserId: request.user.id,
            requesterRole: request.user.role,
            ownerUserId: order.user_id,
        });

        return await enrichOrder(order.id);
    }

    @Post('/:id/cancel')
    @UseBefore(authMiddleware)
    async cancel(@Req() request: RequestWithUser, @Param('id') id: number) {
        const repo = dataSource.getRepository(Order);
        const order = await repo.findOne({
            where: { id },
            relations: { items: true },
        });
        if (!order) throw new NotFoundError('Order not found');

        assertAdminOrOwner({
            requesterUserId: request.user.id,
            requesterRole: request.user.role,
            ownerUserId: order.user_id,
        });

        if (order.status !== 'PENDING') {
            throw new BadRequestError('Order cannot be canceled');
        }

        await cancelOrder(order);
        order.status = 'CANCELED';
        await repo.save(order);

        return await enrichOrder(order.id);
    }
}
