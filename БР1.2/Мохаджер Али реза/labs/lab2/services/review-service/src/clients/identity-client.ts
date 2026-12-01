import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.IDENTITY_SERVICE_URL, SETTINGS.SERVICE_KEY);

export async function getUser(userId: number) {
    try {
        return await client.get(`/internal/v1/users/${userId}`);
    } catch {
        return { id: userId, first_name: 'User', last_name: String(userId) };
    }
}
