import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.CART_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function getCartByUser(userId: number) {
    return client.get<{
        cart_id: number;
        items: { carpet_id: number; quantity: number }[];
    }>(`/internal/v1/carts/by-user/${userId}`);
}

export async function clearCartByUser(userId: number) {
    return client.delete(`/internal/v1/carts/by-user/${userId}`);
}
