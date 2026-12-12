import {
    BadRequestError,
    Body,
    Get,
    NotFoundError,
    Param,
    Post,
    QueryParam,
    UseBefore,
} from 'routing-controllers';
import { JsonController } from 'routing-controllers';
import { IsArray, IsInt, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

import { In } from 'typeorm';
import dataSource from '../config/data-source';
import { Carpet } from '../models/carpet.entity';
import { InventoryReservation } from '../models/inventory-reservation.entity';
import SETTINGS from '../config/settings';
import { createServiceKeyMiddleware } from '../../../shared/src';

const serviceKey = createServiceKeyMiddleware(SETTINGS.SERVICE_KEY);

class ReserveItemDto {
    @IsInt() @Type(() => Number) carpet_id: number;
    @IsInt() @Min(1) @Type(() => Number) quantity: number;
}

class ReserveDto {
    @IsString() @Type(() => String) reservation_id: string;
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ReserveItemDto)
    items: ReserveItemDto[];
}

class ReleaseDto {
    @IsOptional() @IsString() @Type(() => String) reservation_id?: string;
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => ReserveItemDto)
    items?: ReserveItemDto[];
}

@JsonController()
class InternalController {
    @Get('/carpets/:carpetId')
    @UseBefore(serviceKey)
    async getCarpet(@Param('carpetId') carpetId: number) {
        const carpet = await dataSource.getRepository(Carpet).findOne({
            where: { id: carpetId },
            relations: { category: true },
        });
        if (!carpet) throw new NotFoundError('Carpet not found');
        return {
            id: carpet.id,
            category_id: carpet.category.id,
            title: carpet.title,
            price: carpet.price,
            stock: carpet.stock,
            is_published: carpet.is_published,
        };
    }

    @Get('/carpets')
    @UseBefore(serviceKey)
    async getCarpetsBatch(@QueryParam('ids') ids: string) {
        const idList = ids.split(',').map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
        const carpets = await dataSource.getRepository(Carpet).find({
            where: { id: In(idList) },
            relations: { category: true },
        });
        return {
            items: carpets.map((c) => ({
                id: c.id,
                category_id: c.category.id,
                title: c.title,
                price: c.price,
                stock: c.stock,
                is_published: c.is_published,
                category: c.category,
            })),
        };
    }

    @Post('/inventory/reserve')
    @UseBefore(serviceKey)
    async reserve(@Body({ type: ReserveDto }) dto: ReserveDto) {
        const carpetRepo = dataSource.getRepository(Carpet);
        const resRepo = dataSource.getRepository(InventoryReservation);

        const existing = await resRepo.findOneBy({ reservation_id: dto.reservation_id });
        if (existing) {
            const rows = await resRepo.find({ where: { reservation_id: dto.reservation_id } });
            const items = await Promise.all(
                rows.map(async (r) => {
                    const c = await carpetRepo.findOneBy({ id: r.carpet_id });
                    return {
                        carpet_id: r.carpet_id,
                        price: c!.price,
                        quantity: r.quantity,
                    };
                }),
            );
            return { reservation_id: dto.reservation_id, items };
        }

        const resultItems: { carpet_id: number; price: string; quantity: number }[] = [];

        await dataSource.transaction(async (manager) => {
            for (const item of dto.items) {
                const carpet = await manager
                    .getRepository(Carpet)
                    .createQueryBuilder('c')
                    .setLock('pessimistic_write')
                    .where('c.id = :id', { id: item.carpet_id })
                    .getOne();

                if (!carpet) throw new NotFoundError(`Carpet ${item.carpet_id} not found`);
                if (carpet.stock < item.quantity) {
                    const err: any = new Error('Not enough stock');
                    err.httpCode = 409;
                    throw err;
                }

                carpet.stock -= item.quantity;
                await manager.getRepository(Carpet).save(carpet);

                await manager.getRepository(InventoryReservation).save({
                    reservation_id: dto.reservation_id,
                    carpet_id: item.carpet_id,
                    quantity: item.quantity,
                    status: 'ACTIVE',
                });

                resultItems.push({
                    carpet_id: item.carpet_id,
                    price: carpet.price,
                    quantity: item.quantity,
                });
            }
        });

        return { reservation_id: dto.reservation_id, items: resultItems };
    }

    @Post('/inventory/release')
    @UseBefore(serviceKey)
    async release(@Body({ type: ReleaseDto }) dto: ReleaseDto) {
        const carpetRepo = dataSource.getRepository(Carpet);
        const resRepo = dataSource.getRepository(InventoryReservation);

        let rows: InventoryReservation[] = [];

        if (dto.reservation_id) {
            rows = await resRepo.find({
                where: { reservation_id: dto.reservation_id, status: 'ACTIVE' },
            });
        } else if (dto.items) {
            rows = dto.items.map((i) => ({
                carpet_id: i.carpet_id,
                quantity: i.quantity,
            })) as InventoryReservation[];
        } else {
            throw new BadRequestError('reservation_id or items required');
        }

        await dataSource.transaction(async (manager) => {
            for (const row of rows) {
                const carpet = await manager.getRepository(Carpet).findOneBy({
                    id: row.carpet_id,
                });
                if (carpet) {
                    carpet.stock += row.quantity;
                    await manager.getRepository(Carpet).save(carpet);
                }
                if (dto.reservation_id && 'id' in row) {
                    await manager.getRepository(InventoryReservation).update(
                        { id: (row as InventoryReservation).id },
                        { status: 'RELEASED' },
                    );
                }
            }
        });

        return { released: true };
    }
}

export default InternalController;
