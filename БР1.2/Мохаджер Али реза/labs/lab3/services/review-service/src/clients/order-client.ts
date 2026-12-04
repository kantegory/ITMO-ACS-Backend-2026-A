import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.ORDER_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function hasPurchased(userId: number, carpetId: number): Promise<boolean> {
    const data = await client.get<{ purchased: boolean }>(
        `/internal/v1/orders/has-purchase?userId=${userId}&carpetId=${carpetId}`,
    );
    return data.purchased;
}
