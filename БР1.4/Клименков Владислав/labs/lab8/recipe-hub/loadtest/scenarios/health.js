/**
 * Сценарий «health»: три health-эндпоинта по кругу.
 *
 * Нужен как базовый уровень: показывает накладные расходы самого шлюза и
 * проксирования без работы с БД. Если health деградирует, проблема в сети или
 * в самом шлюзе, а не в запросах к PostgreSQL.
 */
import { call } from '../lib/http.js';

const CHECKS = [
    ['health_gateway', '/api-gateway-health'],
    ['health_user', '/user-service-health'],
    ['health_recipe', '/recipe-service-health'],
];

export function health() {
    const [name, path] = CHECKS[__ITER % CHECKS.length];
    return call({
        name,
        kind: 'health',
        method: 'GET',
        path,
        expected: 200,
    });
}
