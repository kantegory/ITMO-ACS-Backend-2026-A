import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.CATALOG_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function carpetExists(carpetId: number): Promise<boolean> {
    try {
        await client.get(`/internal/v1/carpets/${carpetId}`);
        return true;
    } catch (e: any) {
        if (e.httpCode === 404) return false;
        throw e;
    }
}
