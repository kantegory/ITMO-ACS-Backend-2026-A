import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.CATALOG_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function reserveInventory(
    reservationId: string,
    items: { carpet_id: number; quantity: number }[],
) {
    return client.post<{
        reservation_id: string;
        items: { carpet_id: number; price: string; quantity: number }[];
    }>('/internal/v1/inventory/reserve', {
        reservation_id: reservationId,
        items,
    });
}

export async function releaseInventory(
    reservationId?: string,
    items?: { carpet_id: number; quantity: number }[],
) {
    return client.post('/internal/v1/inventory/release', {
        ...(reservationId ? { reservation_id: reservationId } : {}),
        ...(items ? { items } : {}),
    });
}

export async function getCarpetsBatch(ids: number[]) {
    if (ids.length === 0) return [];
    const data = await client.get<{ items: any[] }>(
        `/internal/v1/carpets?ids=${ids.join(',')}`,
    );
    return data.items;
}
