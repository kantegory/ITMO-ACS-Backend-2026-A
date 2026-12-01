import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.CATALOG_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function getCarpetsBatch(ids: number[]) {
    if (ids.length === 0) return [];
    const data = await client.get<{ items: any[] }>(
        `/internal/v1/carpets?ids=${ids.join(',')}`,
    );
    return data.items;
}
