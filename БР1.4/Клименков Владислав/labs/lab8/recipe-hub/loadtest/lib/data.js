/**
 * Подготовка данных для нагрузочного теста (k6 setup).
 *
 * Стенд одноразовый, поэтому данные создаются через публичный API и не
 * удаляются: каждый прогон использует свой RUN_ID, конфликтов между прогонами
 * нет. Скрипт не ходит в БД напрямую — только HTTP, как настоящий клиент.
 *
 * Что готовится:
 *   * справочники (типы блюд, ингредиенты) — если есть пароль администратора;
 *   * SEED_USERS пользователей с валидными JWT;
 *   * SEED_RECIPES опубликованных рецептов с типами блюд и ингредиентами;
 *   * подписки, чтобы лента (/users/me/feed) была непустой;
 *   * комментарии и оценки, чтобы чтение карточек было реалистичным.
 */
import http from 'k6/http';

import {
    ADMIN_PASSWORD,
    ADMIN_USERNAME,
    BASE_URL,
    RUN_ID,
    SEED_COMMENTS,
    SEED_RECIPES,
    SEED_USERS,
    USER_PASSWORD,
} from './config.js';
import { pick, randomInt } from './random.js';

/**
 * Запрос из setup(). В отличие от lib/http.js не пишет пользовательские
 * метрики: подготовка данных не должна попадать в статистику нагрузки.
 */
function request(method, path, { body, token, expected = 200 } = {}) {
    const headers = {};
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = http.request(
        method,
        `${BASE_URL}${path}`,
        body === undefined ? null : JSON.stringify(body),
        { headers, tags: { phase: 'setup' } }
    );

    const expectedList = Array.isArray(expected) ? expected : [expected];
    if (!expectedList.includes(response.status)) {
        throw new Error(
            `setup: ${method} ${path} → ${response.status} (ожидался ${expectedList.join('/')}): ` +
                String(response.body).slice(0, 300)
        );
    }
    return response;
}

function login(username, password) {
    return request('POST', '/auth/login', {
        body: { username, password },
        expected: 200,
    }).json('jwtToken');
}

/** Создать справочник, если его ещё нет; вернуть id всех записей. */
function ensureDirectory(resource, titles, token) {
    const existing = request('GET', `/${resource}?limit=100`, { token }).json('items') || [];
    const byTitle = new Map(existing.map((item) => [item.title, item.id]));

    for (const title of titles) {
        if (!byTitle.has(title)) {
            const created = request('POST', `/${resource}`, {
                body: { title },
                token,
                expected: 201,
            });
            byTitle.set(title, created.json('id'));
        }
    }
    return [...byTitle.values()];
}

export function setup() {
    const startedAt = new Date().toISOString();

    // 1. Справочники. Без пароля администратора их создать нельзя, но сценарии
    //    работают и без фильтров — просто будет меньше вариантов запросов.
    let dishTypeIds = [];
    let ingredientIds = [];
    if (ADMIN_PASSWORD) {
        const adminToken = login(ADMIN_USERNAME, ADMIN_PASSWORD);
        dishTypeIds = ensureDirectory(
            'dish-types',
            ['Супы', 'Салаты', 'Десерты', 'Выпечка'],
            adminToken
        );
        ingredientIds = ensureDirectory(
            'ingredients',
            ['Картофель', 'Морковь', 'Лук', 'Мука', 'Молоко', 'Сыр'],
            adminToken
        );
    }

    // 2. Пользователи.
    const users = [];
    for (let i = 0; i < SEED_USERS; i += 1) {
        const username = `lt_${RUN_ID}_u${i}`;
        const registration = request('POST', '/auth/register', {
            body: {
                username,
                password: USER_PASSWORD,
                firstName: 'Нагрузка',
                lastName: `Тестовая ${i}`,
            },
            expected: 201,
        });
        users.push({
            id: registration.json('id'),
            username,
            token: login(username, USER_PASSWORD),
        });
    }

    // 3. Рецепты. Автор выбирается по кругу, чтобы у каждого были публикации.
    const recipeIds = [];
    for (let i = 0; i < SEED_RECIPES; i += 1) {
        const author = users[i % users.length];
        const body = {
            title: `LT ${RUN_ID} #${i}`,
            description: 'Рецепт, созданный нагрузочным тестом',
            difficulty: pick(['easy', 'medium', 'hard']),
            isPublished: true,
        };
        if (dishTypeIds.length > 0) {
            body.dishTypeIds = [pick(dishTypeIds)];
        }
        if (ingredientIds.length > 0) {
            const chosen = new Set([pick(ingredientIds), pick(ingredientIds)]);
            body.ingredientIds = [...chosen];
        }
        const created = request('POST', '/recipes', {
            body,
            token: author.token,
            expected: 201,
        });
        recipeIds.push(created.json('id'));
    }

    // 4. Подписки: каждый подписан на следующего. Так лента непустая.
    if (users.length > 1) {
        for (let i = 0; i < users.length; i += 1) {
            const from = users[i];
            const to = users[(i + 1) % users.length];
            if (from.id !== to.id) {
                request('POST', `/users/${to.id}/subscribe`, {
                    token: from.token,
                    expected: [200, 409],
                });
            }
        }
    }

    // 5. Комментарии и оценки — чтобы списки и карточки были «живыми».
    for (const recipeId of recipeIds) {
        for (let c = 0; c < SEED_COMMENTS; c += 1) {
            request('POST', `/recipes/${recipeId}/comments`, {
                body: { text: `Нагрузочный комментарий ${RUN_ID}` },
                token: pick(users).token,
                expected: 201,
            });
        }
        request('PUT', `/recipes/${recipeId}/rating`, {
            body: { rating: randomInt(1, 10) },
            token: pick(users).token,
            expected: 200,
        });
    }

    return {
        runId: RUN_ID,
        startedAt,
        // Момент окончания подготовки: от него считается чистая длительность
        // нагрузки без setup (k6 включает setup в testRunDurationMs).
        setupFinishedAt: Date.now(),
        users,
        recipeIds,
        dishTypeIds,
        ingredientIds,
        counts: {
            users: users.length,
            recipes: recipeIds.length,
            comments: recipeIds.length * SEED_COMMENTS,
            dishTypes: dishTypeIds.length,
            ingredients: ingredientIds.length,
        },
    };
}

export function teardown(data) {
    console.log(
        JSON.stringify({
            event: 'loadtest_setup_summary',
            runId: data.runId,
            startedAt: data.startedAt,
            finishedAt: new Date().toISOString(),
            counts: data.counts,
        })
    );
}
