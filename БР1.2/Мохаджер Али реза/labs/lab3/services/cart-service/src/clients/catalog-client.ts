import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.CATALOG_SERVICE_URL, SETTINGS.SERVICE_KEY);

export type CarpetSnapshot = {
    id: number;
    title: string;
    price: string;
    stock: number;
    is_published: boolean;
    category?: { id: number; title: string };
};

export async function getCarpet(carpetId: number): Promise<CarpetSnapshot | null> {
    try {
        return await client.get<CarpetSnapshot>(`/internal/v1/carpets/${carpetId}`);
    } catch (e: any) {
        if (e.httpCode === 404) return null;
        throw e;
    }
}

export async function getCarpetsBatch(ids: number[]): Promise<CarpetSnapshot[]> {
    if (ids.length === 0) return [];
    const data = await client.get<{ items: CarpetSnapshot[] }>(
        `/internal/v1/carpets?ids=${ids.join(',')}`,
    );
    return data.items;
}
