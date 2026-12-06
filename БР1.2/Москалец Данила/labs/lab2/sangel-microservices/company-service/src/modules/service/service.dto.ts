import { z } from 'zod';

const PriceSchema = z.number().min(0).max(99999999.99).refine(
  (price) => Number(price.toFixed(2)) === price, 'Price must use at most two decimal places',
);

const BooleanQuerySchema = z.preprocess((value) => {
  if (value === undefined) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
  }
  return value;
}, z.boolean().optional());

// Create Service
export const CreateServiceSchema = z.object({
  params: z.object({
    company_id: z.coerce.number().int().positive().max(2147483647),
  }),
  body: z.object({
    name: z.string().trim().min(1, 'Name is required').max(256),
    description: z.string().max(4096).optional().nullable(),
    price: PriceSchema,
    is_published: z.boolean().default(true).optional(),
    category_ids: z.array(z.number().int().positive().max(2147483647)).optional().default([]),
  }),
});

export type CreateServiceDto = z.infer<typeof CreateServiceSchema>['body'];

// Update Service
export const UpdateServiceSchema = z.object({
  params: z.object({
    service_id: z.coerce.number().int().positive().max(2147483647),
  }),
  body: z.object({
    name: z.string().trim().min(1).max(256).optional(),
    description: z.string().max(4096).nullable().optional(),
    price: PriceSchema.optional(),
    is_published: z.boolean().optional(),
    category_ids: z.array(z.number().int().positive().max(2147483647)).optional(),
  }),
});

export type UpdateServiceDto = z.infer<typeof UpdateServiceSchema>['body'];

// List Services Query
export const ServiceListQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).max(10000000).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    company_id: z.coerce.number().int().positive().max(2147483647).optional(),
    category_id: z.coerce.number().int().positive().max(2147483647).optional(),
    price_min: z.coerce.number().min(0).optional(),
    price_max: z.coerce.number().min(0).optional(),
    with_discount: BooleanQuerySchema,
    sort_by: z.enum(['created_at', 'price', 'final_price', 'rating']).default('created_at'),
    sort_order: z.enum(['asc', 'desc']).default('desc'),
  }),
});

export const CompanyServicesQuerySchema = z.object({
  query: ServiceListQuerySchema.shape.query.pick({
    page: true, page_size: true, category_id: true, sort_order: true,
  }).extend({
    sort_by: z.enum(['created_at', 'name', 'price', 'base_price', 'final_price']).default('created_at'),
  }),
});

export type CompanyServicesQuery = z.infer<typeof CompanyServicesQuerySchema>['query'];

export type ServiceListQuery = z.infer<typeof ServiceListQuerySchema>['query'];

export interface DiscountShortResponse {
  id: number;
  percentage: number;
  start_at: Date;
  end_at: Date;
  is_active: boolean;
}

export interface CategoryResponse {
  id: number;
  title: string;
}