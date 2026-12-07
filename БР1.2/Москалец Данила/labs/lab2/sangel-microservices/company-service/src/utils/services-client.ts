import axios from 'axios';
import { settings } from '../config/settings';

export interface Rating {
  avg_rating: number | null;
  total_reviews: number;
}

export const emptyRating: Rating = { avg_rating: null, total_reviews: 0 };
const http = axios.create({ timeout: 3000 });

export async function getRatings(resource: 'companies' | 'services', ids?: number[]) {
  if (ids?.length === 0) return new Map<number, Rating>();
  const { data } = await http.post<Array<Rating & { id: number }>>(
    `${settings.orderServiceUrl}/internal/ratings/${resource}`,
    ids ? { ids } : {},
  );
  return new Map(data.map(({ id, ...rating }) => [id, rating]));
}

export async function getOwner(id: number) {
  try {
    const { data } = await http.get<{ id: number; first_name: string; last_name: string }>(
      `${settings.userServiceUrl}/internal/users/${id}`,
    );
    return { id: data.id, first_name: data.first_name, last_name: data.last_name };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return { id, first_name: '', last_name: '' };
    }
    throw error;
  }
}
