import SETTINGS from '../config/settings';
import { ServiceClient } from '../../../shared/src';

const client = new ServiceClient(SETTINGS.REVIEW_SERVICE_URL, SETTINGS.SERVICE_KEY);

export type ReviewAggregate = {
    carpet_id: number;
    avg_rating: number | null;
    count: number;
};

export async function fetchReviewAggregates(
    carpetIds: number[],
): Promise<Record<number, ReviewAggregate>> {
    if (carpetIds.length === 0) return {};

    try {
        const data = await client.get<{ items: ReviewAggregate[] }>(
            `/internal/v1/reviews/aggregate?ids=${carpetIds.join(',')}`,
        );
        return Object.fromEntries(data.items.map((a) => [a.carpet_id, a]));
    } catch {
        return {};
    }
}
