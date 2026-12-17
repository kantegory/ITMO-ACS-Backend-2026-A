import axios from 'axios';
import { settings } from '../../config/settings';
import {
  ActivityReportQuery, ActivityReportResponse, CompanyReportQuery, CompanyReportResponse,
  CompanyListQuery, RequestListQuery, UserListQuery,
} from './admin.dto';

const http = axios.create({ timeout: 8000 });

function reportPeriod(query: ActivityReportQuery) {
  const end = query.to ? new Date(query.to) : new Date();
  const start = new Date(end);
  if (query.period === 'month') {
    const day = start.getUTCDate();
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 1);
    const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
    start.setUTCDate(Math.min(day, lastDay));
  } else {
    start.setUTCDate(start.getUTCDate() - (query.period === 'day' ? 1 : 7));
  }

  return { from: query.from ?? start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}

async function getData<T>(url: string, params?: object, authorization?: string): Promise<T> {
  const { data } = await http.get<T>(url, { params, headers: { authorization } });
  return data;
}

async function getName(resource: 'companies' | 'services', id: number): Promise<string> {
  try {
    const data = await getData<{ title?: string; name?: string }>(
      `${settings.companyServiceUrl}/internal/${resource}/${id}`,
    );
    return data.title ?? data.name ?? '';
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return '';
    throw error;
  }
}

export class AdminService {
  async findAllUsers(query: UserListQuery, authorization: string) {
    const response = await getData<{ data: unknown }>(`${settings.userServiceUrl}/internal/admin/users`, query, authorization);
    return response.data;
  }

  async findUserById(id: number, authorization: string) {
    const response = await getData<{ data: unknown }>(`${settings.userServiceUrl}/internal/admin/users/${id}`, undefined, authorization);
    return response.data;
  }

  async deleteUser(id: number, authorization: string): Promise<void> {
    await http.delete(`${settings.userServiceUrl}/internal/admin/users/${id}`, { headers: { authorization } });
  }

  async findAllCompanies(query: CompanyListQuery) {
    const response = await getData<{ data: unknown }>(`${settings.companyServiceUrl}/api/v1/companies`, query);
    return response.data;
  }

  async findAllRequests(query: RequestListQuery, authorization: string) {
    return getData<unknown>(`${settings.orderServiceUrl}/internal/admin/requests`, query, authorization);
  }

  async getActivityReport(query: ActivityReportQuery, authorization: string): Promise<ActivityReportResponse> {
    const period = reportPeriod(query);
    if (period.from > period.to) {
      throw Object.assign(new Error('from must be on or before to'), { statusCode: 400 });
    }
    const [users, companies, orders] = await Promise.all([
      getData<{ total: number; dynamics: ActivityReportResponse['new_users_dynamics'] }>(
        `${settings.userServiceUrl}/internal/admin/stats`, { ...period, period: query.period }, authorization,
      ),
      getData<{ companies: number; services: number }>(`${settings.companyServiceUrl}/internal/stats`),
      getData<{
        requests: number;
        reviews: number;
        requests_by_status: ActivityReportResponse['requests_by_status'];
        top_companies: Array<Omit<ActivityReportResponse['top_companies'][number], 'title'>>;
      }>(`${settings.orderServiceUrl}/internal/admin/stats`, period, authorization),
    ]);

    const topCompanies = await Promise.all(orders.top_companies.map(async (company) => ({
      ...company, title: await getName('companies', company.id),
    })));

    return {
      period,
      totals: { users: users.total, ...companies, requests: orders.requests, reviews: orders.reviews },
      requests_by_status: orders.requests_by_status,
      top_companies: topCompanies,
      new_users_dynamics: users.dynamics,
    };
  }

  async getCompanyReport(id: number, query: CompanyReportQuery, authorization: string): Promise<CompanyReportResponse> {
    await getData(`${settings.companyServiceUrl}/internal/companies/${id}`);
    const report = await getData<CompanyReportResponse>(
      `${settings.orderServiceUrl}/internal/admin/companies/${id}/report`, query, authorization,
    );
    const topServices = await Promise.all(report.top_services.map(async (service) => ({
      ...service, name: await getName('services', service.service_id),
    })));
    return { ...report, top_services: topServices };
  }
}
