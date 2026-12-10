import axios from 'axios';
import { settings } from '../config/settings';

export interface ServiceInfo {
  id: number;
  name: string;
  company_id: number;
  company_title: string;
  owner_id: number;
  base_price: number;
  is_published: boolean;
}

export interface CompanyInfo {
  id: number;
  title: string;
  owner_id: number;
}

const http = axios.create({ timeout: 3000 });

export async function getServiceInfo(serviceId: number): Promise<ServiceInfo | null> {
  try {
    const { data } = await http.get<ServiceInfo>(`${settings.companyServiceUrl}/internal/services/${serviceId}`);
    return data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

export async function getCompanyInfo(companyId: number): Promise<CompanyInfo | null> {
  try {
    const { data } = await http.get<CompanyInfo>(`${settings.companyServiceUrl}/internal/companies/${companyId}`);
    return data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

export async function getUserInfo(userId: number) {
  try {
    const { data } = await http.get<{ id: number; first_name: string; last_name: string }>(
      `${settings.userServiceUrl}/internal/users/${userId}`,
    );
    return { id: data.id, first_name: data.first_name, last_name: data.last_name };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

export async function getServiceCompanyIds() {
  const { data } = await http.get<{ id: number; company_id: number }[]>(
    `${settings.companyServiceUrl}/internal/services`,
  );
  return data;
}
