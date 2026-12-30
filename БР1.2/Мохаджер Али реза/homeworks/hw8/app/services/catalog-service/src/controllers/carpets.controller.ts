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
    QueryParam,
    UseBefore,
} from 'routing-controllers';
import {
    IsBoolean,
    IsIn,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Min,
} from 'class-validator';
import { Type } from 'class-transformer';

import dataSource from '../config/data-source';
import { Carpet, CarpetShape } from '../models/carpet.entity';
import { Category } from '../models/category.entity';
import { CarpetImage } from '../models/carpet-image.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    requireAdmin,
} from '../../../shared/src';
import SETTINGS from '../config/settings';
import { fetchReviewAggregates } from '../clients/review-client';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class CarpetCreateDto {
    @IsString() @Type(() => String) title: string;
    @IsInt() @Type(() => Number) category_id: number;
    @IsOptional() @IsString() @Type(() => String) description?: string;
    @IsNumber() @Min(0) @Type(() => Number) price: number;
    @IsInt() @Min(0) @Type(() => Number) stock: number;
    @IsIn(['RECTANGLE', 'SQUARE', 'CIRCLE', 'ELLIPSE', 'RUNNER', 'CUSTOM'])
    @Type(() => String)
    shape: CarpetShape;
    @IsOptional() @IsNumber() @Type(() => Number) length?: number;
    @IsOptional() @IsNumber() @Type(() => Number) width?: number;
    @IsOptional() @IsNumber() @Type(() => Number) diameter?: number;
    @IsOptional() @IsString() @Type(() => String) material?: string;
    @IsOptional() @IsString() @Type(() => String) pattern?: string;
    @IsOptional() @IsString() @Type(() => String) color?: string;
    @IsOptional() @IsBoolean() is_handmade?: boolean;
    @IsOptional() @IsBoolean() is_published?: boolean;
}

class CarpetUpdateDto {
    @IsOptional() @IsString() @Type(() => String) title?: string;
    @IsOptional() @IsInt() @Type(() => Number) category_id?: number;
    @IsOptional() @IsString() @Type(() => String) description?: string;
    @IsOptional() @IsNumber() @Min(0) @Type(() => Number) price?: number;
    @IsOptional() @IsInt() @Min(0) @Type(() => Number) stock?: number;
    @IsOptional()
    @IsIn(['RECTANGLE', 'SQUARE', 'CIRCLE', 'ELLIPSE', 'RUNNER', 'CUSTOM'])
    @Type(() => String)
    shape?: CarpetShape;
    @IsOptional() @IsNumber() @Type(() => Number) length?: number;
    @IsOptional() @IsNumber() @Type(() => Number) width?: number;
    @IsOptional() @IsNumber() @Type(() => Number) diameter?: number;
    @IsOptional() @IsString() @Type(() => String) material?: string;
    @IsOptional() @IsString() @Type(() => String) pattern?: string;
    @IsOptional() @IsString() @Type(() => String) color?: string;
    @IsOptional() @IsBoolean() is_handmade?: boolean;
    @IsOptional() @IsBoolean() is_published?: boolean;
}

function toNumberOrUndefined(v: any): number | undefined {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
}

async function enrichCarpet(carpet: Carpet, aggregates: Record<number, { avg_rating: number | null; count: number }>) {
    const imgRepo = dataSource.getRepository(CarpetImage);
    const mainImg = await imgRepo.findOne({
        where: { carpet: { id: carpet.id }, is_main: true },
        order: { created_at: 'ASC' },
    });
    const agg = aggregates[carpet.id];
    return {
        ...carpet,
        main_image_url: mainImg?.image_url ?? null,
        rating_avg: agg?.avg_rating ?? null,
        reviews_count: agg?.count ?? 0,
    };
}

@EntityController({ baseRoute: '/carpets', entity: Carpet })
export default class CarpetsController extends BaseController {
    @Get('')
    async list(
        @QueryParam('category_id') category_id?: string,
        @QueryParam('shape') shape?: CarpetShape,
        @QueryParam('material') material?: string,
        @QueryParam('color') color?: string,
        @QueryParam('is_handmade') is_handmade?: string,
        @QueryParam('price_min') price_min?: string,
        @QueryParam('price_max') price_max?: string,
        @QueryParam('limit') limit = 20,
        @QueryParam('offset') offset = 0,
    ) {
        const qb = dataSource
            .getRepository(Carpet)
            .createQueryBuilder('carpet')
            .leftJoinAndSelect('carpet.category', 'category');

        qb.where('carpet.is_published = :pub', { pub: true });

        const catId = toNumberOrUndefined(category_id);
        if (catId !== undefined) qb.andWhere('category.id = :catId', { catId });
        if (shape) qb.andWhere('carpet.shape = :shape', { shape });
        if (material)
            qb.andWhere('carpet.material ILIKE :material', { material: `%${material}%` });
        if (color) qb.andWhere('carpet.color ILIKE :color', { color: `%${color}%` });

        const handmade =
            is_handmade === undefined
                ? undefined
                : is_handmade === 'true' || is_handmade === '1';
        if (handmade !== undefined)
            qb.andWhere('carpet.is_handmade = :handmade', { handmade });

        const pmin = toNumberOrUndefined(price_min);
        const pmax = toNumberOrUndefined(price_max);
        if (pmin !== undefined) qb.andWhere('carpet.price >= :pmin', { pmin });
        if (pmax !== undefined) qb.andWhere('carpet.price <= :pmax', { pmax });

        qb.take(limit).skip(offset).orderBy('carpet.created_at', 'DESC');

        const [items, total] = await qb.getManyAndCount();
        const aggregates = await fetchReviewAggregates(items.map((c) => c.id));
        const mapped = await Promise.all(
            items.map((c) => enrichCarpet(c, aggregates)),
        );

        return { total, limit, offset, items: mapped };
    }

    @Post('')
    @UseBefore(authMiddleware, requireAdmin)
    async create(@Body({ type: CarpetCreateDto }) dto: CarpetCreateDto) {
        const category = await dataSource.getRepository(Category).findOneBy({ id: dto.category_id });
        if (!category) throw new BadRequestError('Category not found');

        const carpet = this.repository.create({
            category,
            title: dto.title,
            description: dto.description ?? null,
            price: String(dto.price),
            stock: dto.stock,
            shape: dto.shape,
            length: dto.length !== undefined ? String(dto.length) : null,
            width: dto.width !== undefined ? String(dto.width) : null,
            diameter: dto.diameter !== undefined ? String(dto.diameter) : null,
            material: dto.material ?? null,
            pattern: dto.pattern ?? null,
            color: dto.color ?? null,
            is_handmade: dto.is_handmade ?? false,
            is_published: dto.is_published ?? false,
        });

        return await this.repository.save(carpet);
    }

    @Get('/:id')
    async getById(@Param('id') id: number) {
        const carpet = await dataSource.getRepository(Carpet).findOne({
            where: { id },
            relations: { category: true, images: true },
        });
        if (!carpet) throw new NotFoundError('Carpet not found');

        const aggregates = await fetchReviewAggregates([id]);
        return enrichCarpet(carpet, aggregates);
    }

    @Patch('/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async update(@Param('id') id: number, @Body({ type: CarpetUpdateDto }) dto: CarpetUpdateDto) {
        const carpetRepo = dataSource.getRepository(Carpet);
        const carpet = await carpetRepo.findOne({
            where: { id },
            relations: { category: true },
        });
        if (!carpet) throw new NotFoundError('Carpet not found');

        if (dto.category_id !== undefined) {
            const category = await dataSource.getRepository(Category).findOneBy({ id: dto.category_id });
            if (!category) throw new BadRequestError('Category not found');
            carpet.category = category;
        }

        Object.assign(carpet, {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.price !== undefined ? { price: String(dto.price) } : {}),
            ...(dto.stock !== undefined ? { stock: dto.stock } : {}),
            ...(dto.shape !== undefined ? { shape: dto.shape } : {}),
            ...(dto.length !== undefined ? { length: String(dto.length) } : {}),
            ...(dto.width !== undefined ? { width: String(dto.width) } : {}),
            ...(dto.diameter !== undefined ? { diameter: String(dto.diameter) } : {}),
            ...(dto.material !== undefined ? { material: dto.material } : {}),
            ...(dto.pattern !== undefined ? { pattern: dto.pattern } : {}),
            ...(dto.color !== undefined ? { color: dto.color } : {}),
            ...(dto.is_handmade !== undefined ? { is_handmade: dto.is_handmade } : {}),
            ...(dto.is_published !== undefined ? { is_published: dto.is_published } : {}),
        });

        return await carpetRepo.save(carpet);
    }

    @OnUndefined(204)
    @Delete('/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async remove(@Param('id') id: number) {
        const carpet = await this.repository.findOneBy({ id });
        if (!carpet) throw new NotFoundError('Carpet not found');
        await this.repository.remove(carpet);
    }
}
