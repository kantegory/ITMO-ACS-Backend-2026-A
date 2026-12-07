import { z } from 'zod';

const dates = {
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
};

function validRange({ from, to }: { from?: string; to?: string }) {
  return !from || !to || from <= to;
}

export const ActivityReportQuerySchema = z.object({
  period: z.enum(['day', 'week', 'month']).default('month'),
  ...dates,
}).refine(validRange, 'from must be on or before to');

export const CompanyReportQuerySchema = z.object(dates).refine(validRange, 'from must be on or before to');

const pagination = {
  page: z.coerce.number().int().min(1).max(10000000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
};

export const UserListQuerySchema = z.object({
  ...pagination,
  search: z.string().optional(),
  role: z.enum(['ADMIN', 'USER', 'OWNER']).optional(),
  sort_by: z.enum(['created_at', 'email']).default('created_at'),
});

export const CompanyListQuerySchema = z.object({
  ...pagination,
  search: z.string().optional(),
  sort_by: z.enum(['created_at', 'title', 'rating']).default('created_at'),
});

export const RequestListQuerySchema = z.object({
  ...pagination,
  company_id: z.coerce.number().int().positive().max(2147483647).optional(),
  status: z.enum(['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED']).optional(),
  sort_by: z.enum(['created_at', 'status']).default('created_at'),
});

export type UserListQuery = z.infer<typeof UserListQuerySchema>;
export type CompanyListQuery = z.infer<typeof CompanyListQuerySchema>;
export type RequestListQuery = z.infer<typeof RequestListQuerySchema>;
export type ActivityReportQuery = z.infer<typeof ActivityReportQuerySchema>;
export type CompanyReportQuery = z.infer<typeof CompanyReportQuerySchema>;

// Response Types
export interface ActivityReportResponse {
  period: {
    from: string;
    to: string;
  };
  totals: {
    users: number;
    companies: number;
    services: number;
    requests: number;
    reviews: number;
  };
  requests_by_status: {
    pending: number;
    accepted: number;
    rejected: number;
    cancelled: number;
  };
  top_companies: Array<{
    id: number;
    title: string;
    requests_accepted: number;
    avg_rating: number | null;
  }>;
  new_users_dynamics: Array<{
    date: string;
    count: number;
  }>;
}

export interface CompanyReportResponse {
  company_id: number;
  period: {
    from: string;
    to: string;
  };
  requests_total: number;
  requests_by_status: {
    pending: number;
    accepted: number;
    rejected: number;
    cancelled: number;
  };
  top_services: Array<{
    service_id: number;
    name: string;
    requests_count: number;
    avg_rating: number | null;
  }>;
  avg_rating: number | null;
  total_reviews: number;
}