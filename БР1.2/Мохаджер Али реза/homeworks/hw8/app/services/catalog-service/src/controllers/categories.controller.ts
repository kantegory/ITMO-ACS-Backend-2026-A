import { BadRequestError, NotFoundError, Body, Delete, OnUndefined, Get, Param, Patch, Post, UseBefore } from 'routing-controllers';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

import { Category } from '../models/category.entity';
import { EntityController } from '../common/entity-controller';
import {
    BaseController,
    createAuthMiddleware,
    requireAdmin,
} from '../../../shared/src';
import SETTINGS from '../config/settings';

const authMiddleware = createAuthMiddleware(SETTINGS.JWT_SECRET_KEY);

class CategoryCreateDto {
    @IsString() @Type(() => String) title: string;
    @IsOptional() @IsString() @Type(() => String) description?: string;
    @IsOptional() @IsBoolean() is_published?: boolean;
}

class CategoryUpdateDto {
    @IsOptional() @IsString() @Type(() => String) title?: string;
    @IsOptional() @IsString() @Type(() => String) description?: string;
    @IsOptional() @IsBoolean() is_published?: boolean;
}

@EntityController({ baseRoute: '/categories', entity: Category })
export default class CategoriesController extends BaseController {
    @Get('')
    async list() {
        return await this.repository.find({ order: { created_at: 'DESC' } });
    }

    @Post('')
    @UseBefore(authMiddleware, requireAdmin)
    async create(@Body({ type: CategoryCreateDto }) dto: CategoryCreateDto) {
        const category = this.repository.create({
            title: dto.title,
            description: dto.description ?? null,
            is_published: dto.is_published ?? true,
        });
        return await this.repository.save(category);
    }

    @Get('/:id')
    async getById(@Param('id') id: number) {
        const category = await this.repository.findOneBy({ id });
        if (!category) throw new BadRequestError('Category not found');
        return category;
    }

    @Patch('/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async update(@Param('id') id: number, @Body({ type: CategoryUpdateDto }) dto: CategoryUpdateDto) {
        const category = await this.repository.findOneBy({ id });
        if (!category) throw new BadRequestError('Category not found');
        Object.assign(category, {
            ...(dto.title !== undefined ? { title: dto.title } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.is_published !== undefined ? { is_published: dto.is_published } : {}),
        });
        return await this.repository.save(category);
    }

    // Without an explicit status, routing-controllers maps void to 404.
    @OnUndefined(204)
    @Delete('/:id')
    @UseBefore(authMiddleware, requireAdmin)
    async remove(@Param('id') id: number) {
        const category = await this.repository.findOneBy({ id });
        if (!category) throw new NotFoundError('Category not found');
        await this.repository.remove(category);
    }
}
