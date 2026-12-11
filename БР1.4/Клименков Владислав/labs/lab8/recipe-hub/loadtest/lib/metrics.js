/**
 * Пользовательские метрики k6.
 *
 * Зачем свои метрики, если есть встроенные:
 *   * `duration_<kind>` — p95 по классам операций (чтение / запись / авторизация /
 *     health). Именно эти значения сравниваются с SLO в порогах;
 *   * `failed_<kind>` — доля неуспешных ответов по классам;
 *   * `ep_<endpoint>` и `epfail_<endpoint>` — длительность и доля ошибок по
 *     каждому эндпоинту, из них строится таблица в отчёте.
 *
 * Все метрики объявляются в init-контексте (на верхнем уровне модуля), иначе
 * k6 не даст их создать во время выполнения.
 */
import { Trend, Rate, Counter } from 'k6/metrics';

/** Класс операции для каждого эндпоинта. */
export const ENDPOINT_KIND = {
    recipes_list: 'read',
    recipe_detail: 'read',
    comments_list: 'read',
    feed: 'read',
    dish_types: 'read',
    ingredients: 'read',
    rating_get: 'read',
    recipe_create: 'write',
    comment_create: 'write',
    rating_put: 'write',
    recipe_save: 'write',
    login: 'auth',
    register: 'auth',
    me: 'auth',
    health_gateway: 'health',
    health_user: 'health',
    health_recipe: 'health',
};

/** Полный список эндпоинтов, по которым собирается статистика. */
export const ENDPOINT_NAMES = Object.keys(ENDPOINT_KIND);

/** Длительность запроса по эндпоинту (мс). */
export const endpointTrends = {};
/** Доля неуспешных ответов по эндпоинту. */
export const endpointFailed = {};
/** Количество запросов по эндпоинту (в Trend нет count). */
export const endpointCount = {};

for (const name of ENDPOINT_NAMES) {
    endpointTrends[name] = new Trend(`ep_${name}`);
    endpointFailed[name] = new Rate(`epfail_${name}`);
    endpointCount[name] = new Counter(`epcount_${name}`);
}

/** Запросы, сделанные сценариями (без setup) — честный RPS нагрузки. */
export const requestsCounter = new Counter('lt_requests');

/** Классы операций: длительность и доля ошибок. */
export const kindDuration = {
    read: new Trend('duration_read'),
    write: new Trend('duration_write'),
    auth: new Trend('duration_auth'),
    health: new Trend('duration_health'),
};

export const kindFailed = {
    read: new Rate('failed_read'),
    write: new Rate('failed_write'),
    auth: new Rate('failed_auth'),
    health: new Rate('failed_health'),
};
