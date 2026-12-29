import {
    BadRequestError,
    Body,
    Delete,
    OnUndefined,
    Get,
    NotFoundError,
    Param,
    Patch,
    Post,
    Req,
    UseBefore,
} from 'routing-controllers';
import { IsInt, Min } from 'class-validator';
import { Type } from 'class-transformer';

import dataSource from '../config/data-source';
import { Cart } from '../models/cart.entity';
import { CartItem } from '../models/cart-item.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    RequestWithUser,
} from '../../../shared/src';
import SETTINGS from '../config/settings';
import { getCarpet, getCarpetsBatch } from '../clients/catalog-client';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class CartItemCreateDto {
    @IsInt() @Type(() => Number) carpet_id: number;
    @IsInt() @Min(1) @Type(() => Number) quantity: number;
}

class CartItemUpdateDto {
    @IsInt() @Min(1) @Type(() => Number) quantity: number;
}

async function getOrCreateCart(userId: number) {
    const cartRepo = dataSource.getRepository(Cart);
    let cart = await cartRepo.findOne({ where: { user_id: userId } });
    if (!cart) {
        cart = cartRepo.create({ user_id: userId });
        cart = await cartRepo.save(cart);
    }
    return cart;
}

async function buildCartRead(userId: number) {
    const cart = await getOrCreateCart(userId);
    const items = await dataSource.getRepository(CartItem).find({
        where: { cart: { id: cart.id } },
        order: { created_at: 'ASC' },
    });

    const carpets = await getCarpetsBatch(items.map((i) => i.carpet_id));
    const carpetMap = Object.fromEntries(carpets.map((c) => [c.id, c]));

    const mappedItems = items.map((i) => {
        const carpet = carpetMap[i.carpet_id];
        const price = carpet ? Number(carpet.price) : 0;
        const subtotal = price * i.quantity;
        return {
            id: i.id,
            carpet: carpet ?? { id: i.carpet_id },
            quantity: i.quantity,
            subtotal,
            created_at: i.created_at,
        };
    });

    const total_price = mappedItems.reduce((sum, it) => sum + it.subtotal, 0);

    return {
        id: cart.id,
        items: mappedItems,
        total_price,
        created_at: cart.created_at,
        updated_at: cart.updated_at,
    };
}

@EntityController({ baseRoute: '/cart', entity: Cart })
export default class CartController extends BaseController {
    @Get('')
    @UseBefore(authMiddleware)
    async get(@Req() request: RequestWithUser) {
        return await buildCartRead(request.user.id);
    }

    @Post('/items')
    @UseBefore(authMiddleware)
    async addItem(
        @Req() request: RequestWithUser,
        @Body({ type: CartItemCreateDto }) dto: CartItemCreateDto,
    ) {
        const carpet = await getCarpet(dto.carpet_id);
        if (!carpet) throw new NotFoundError('Carpet not found');
        if (carpet.stock < dto.quantity) throw new BadRequestError('Not enough stock');

        const cart = await getOrCreateCart(request.user.id);
        const itemRepo = dataSource.getRepository(CartItem);

        const existing = await itemRepo.findOne({
            where: { cart: { id: cart.id }, carpet_id: dto.carpet_id },
        });

        if (existing) {
            const newQty = existing.quantity + dto.quantity;
            if (carpet.stock < newQty) throw new BadRequestError('Not enough stock');
            existing.quantity = newQty;
            await itemRepo.save(existing);
        } else {
            await itemRepo.save(
                itemRepo.create({
                    cart,
                    carpet_id: dto.carpet_id,
                    quantity: dto.quantity,
                }),
            );
        }

        return await buildCartRead(request.user.id);
    }

    @Patch('/items/:item_id')
    @UseBefore(authMiddleware)
    async updateItem(
        @Req() request: RequestWithUser,
        @Param('item_id') itemId: number,
        @Body({ type: CartItemUpdateDto }) dto: CartItemUpdateDto,
    ) {
        const cart = await getOrCreateCart(request.user.id);
        const item = await dataSource.getRepository(CartItem).findOne({
            where: { id: itemId, cart: { id: cart.id } },
        });
        if (!item) throw new NotFoundError('Cart item not found');

        const carpet = await getCarpet(item.carpet_id);
        if (!carpet) throw new NotFoundError('Carpet not found');
        if (carpet.stock < dto.quantity) throw new BadRequestError('Not enough stock');

        item.quantity = dto.quantity;
        await dataSource.getRepository(CartItem).save(item);

        return await buildCartRead(request.user.id);
    }

    @Delete('/items/:item_id')
    @UseBefore(authMiddleware)
    async removeItem(@Req() request: RequestWithUser, @Param('item_id') itemId: number) {
        const cart = await getOrCreateCart(request.user.id);
        const item = await dataSource.getRepository(CartItem).findOne({
            where: { id: itemId, cart: { id: cart.id } },
        });
        if (!item) throw new NotFoundError('Cart item not found');
        await dataSource.getRepository(CartItem).remove(item);
        return await buildCartRead(request.user.id);
    }

    // Without an explicit status, routing-controllers maps void to 404.
    @OnUndefined(204)
    @Delete('/clear')
    @UseBefore(authMiddleware)
    async clear(@Req() request: RequestWithUser) {
        const cart = await getOrCreateCart(request.user.id);
        await dataSource.getRepository(CartItem).delete({ cart: { id: cart.id } });
    }
}
