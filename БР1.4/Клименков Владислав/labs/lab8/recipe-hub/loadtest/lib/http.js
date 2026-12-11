/**
 * Единая обёртка над HTTP-запросами нагрузочного теста.
 *
 * Каждый запрос:
 *   * получает теги `endpoint` и `kind` — по ним считаются пороги и таблицы;
 *   * пишет длительность в `ep_<endpoint>` и `duration_<kind>`;
 *   * пишет результат в `epfail_<endpoint>` и `failed_<kind>`;
 *   * проверяется `check`-ом на ожидаемый статус.
 */
import http from 'k6/http';
import { check } from 'k6';

import { BASE_URL, TIMEOUT } from './config.js';
import {
    endpointCount,
    endpointFailed,
    endpointTrends,
    kindDuration,
    kindFailed,
    requestsCounter,
} from './metrics.js';

/**
 * Выполнить запрос.
 *
 * @param {object} request
 * @param {string} request.name     имя эндпоинта (ключ из metrics.js)
 * @param {string} request.kind     read | write | auth | health
 * @param {string} request.method   HTTP-метод
 * @param {string} request.path     путь относительно BASE_URL
 * @param {object} [request.body]   JSON-тело
 * @param {string} [request.token]  JWT
 * @param {number} [request.expected] ожидаемый статус
 * @returns {object} ответ k6
 */
export function call({ name, kind, method, path, body, token, expected = 200 }) {
    const headers = {};
    let payload = null;

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        payload = JSON.stringify(body);
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = http.request(method, `${BASE_URL}${path}`, payload, {
        headers,
        tags: { endpoint: name, kind },
        timeout: TIMEOUT,
    });

    const failed = response.status !== expected;

    requestsCounter.add(1);

    if (endpointTrends[name]) {
        endpointTrends[name].add(response.timings.duration);
    }
    if (endpointFailed[name]) {
        endpointFailed[name].add(failed);
    }
    if (endpointCount[name]) {
        endpointCount[name].add(1);
    }
    if (kindDuration[kind]) {
        kindDuration[kind].add(response.timings.duration);
    }
    if (kindFailed[kind]) {
        kindFailed[kind].add(failed);
    }

    check(
        response,
        { [`${name}: статус ${expected}`]: (r) => r.status === expected },
        { endpoint: name }
    );

    return response;
}
