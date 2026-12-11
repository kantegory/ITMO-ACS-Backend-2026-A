/**
 * Сценарий «запись»: комментарии, оценки, сохранения и создание рецептов.
 *
 * Запись дороже чтения: транзакция в PostgreSQL, проверка существования
 * рецепта, а для комментария — ещё и запрос пользователя в user-service.
 */
import { RUN_ID } from '../lib/config.js';
import { call } from '../lib/http.js';
import { pick, randomInt, weighted } from '../lib/random.js';

export function write(data) {
    const action = weighted([
        ['comment', 40],
        ['rating', 30],
        ['save', 20],
        ['create', 10],
    ]);
    const user = pick(data.users);
    const recipeId = pick(data.recipeIds);

    if (action === 'comment') {
        return call({
            name: 'comment_create',
            kind: 'write',
            method: 'POST',
            path: `/recipes/${recipeId}/comments`,
            body: { text: `Нагрузочный комментарий ${RUN_ID} ${__VU}-${__ITER}` },
            token: user.token,
            expected: 201,
        });
    }

    if (action === 'rating') {
        return call({
            name: 'rating_put',
            kind: 'write',
            method: 'PUT',
            path: `/recipes/${recipeId}/rating`,
            body: { rating: randomInt(1, 10) },
            token: user.token,
            expected: 200,
        });
    }

    if (action === 'save') {
        return call({
            name: 'recipe_save',
            kind: 'write',
            method: 'POST',
            path: `/recipes/${recipeId}/save`,
            token: user.token,
            expected: 200,
        });
    }

    const body = {
        title: `LT ${RUN_ID} live ${__VU}-${__ITER}`,
        description: 'Рецепт, созданный во время нагрузочного теста',
        difficulty: pick(['easy', 'medium', 'hard']),
        isPublished: true,
    };
    if (data.dishTypeIds.length > 0) {
        body.dishTypeIds = [pick(data.dishTypeIds)];
    }
    if (data.ingredientIds.length > 0) {
        body.ingredientIds = [pick(data.ingredientIds)];
    }

    return call({
        name: 'recipe_create',
        kind: 'write',
        method: 'POST',
        path: '/recipes',
        body,
        token: user.token,
        expected: 201,
    });
}
