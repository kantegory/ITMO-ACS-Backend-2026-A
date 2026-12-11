/**
 * Сценарий «чтение»: то, что делает обычный пользователь, листающий рецепты.
 *
 * Распределение запросов подобрано так, чтобы задеть все «горячие» пути чтения:
 * список с фильтрами, карточку, комментарии (там внутри N+1 запрос в
 * user-service), ленту (композиция на шлюзе) и справочники.
 */
import { call } from '../lib/http.js';
import { pick, randomInt, weighted } from '../lib/random.js';

function randomUser(data) {
    return pick(data.users);
}

function listRecipes(data, user) {
    const variant = randomInt(1, 5);
    let query = '?page=1&limit=20';

    if (variant === 2) {
        query = '?page=2&limit=20&difficulty=easy';
    } else if (variant === 3) {
        query = '?page=1&limit=20&search=LT';
    } else if (variant === 4 && data.dishTypeIds.length > 0) {
        query = `?page=1&limit=20&dishTypeIds=${pick(data.dishTypeIds)}`;
    } else if (variant === 5 && data.ingredientIds.length > 1) {
        const ids = [...new Set([pick(data.ingredientIds), pick(data.ingredientIds)])];
        query = `?page=1&limit=20&ingredientIds=${ids.join(',')}`;
    }

    return call({
        name: 'recipes_list',
        kind: 'read',
        method: 'GET',
        path: `/recipes${query}`,
        token: user.token,
        expected: 200,
    });
}

function recipeDetail(data, user) {
    return call({
        name: 'recipe_detail',
        kind: 'read',
        method: 'GET',
        path: `/recipes/${pick(data.recipeIds)}`,
        token: user.token,
        expected: 200,
    });
}

function comments(data, user) {
    return call({
        name: 'comments_list',
        kind: 'read',
        method: 'GET',
        path: `/recipes/${pick(data.recipeIds)}/comments?page=1&limit=20`,
        token: user.token,
        expected: 200,
    });
}

function feed(data, user) {
    return call({
        name: 'feed',
        kind: 'read',
        method: 'GET',
        path: '/users/me/feed?page=1&limit=20',
        token: user.token,
        expected: 200,
    });
}

function directory(data, user) {
    const resource = Math.random() < 0.5 ? 'dish-types' : 'ingredients';
    return call({
        name: resource === 'dish-types' ? 'dish_types' : 'ingredients',
        kind: 'read',
        method: 'GET',
        path: `/${resource}?limit=50`,
        token: user.token,
        expected: 200,
    });
}

function rating(data, user) {
    return call({
        name: 'rating_get',
        kind: 'read',
        method: 'GET',
        path: `/recipes/${pick(data.recipeIds)}/rating`,
        token: user.token,
        expected: 200,
    });
}

export function read(data) {
    const action = weighted([
        ['list', 30],
        ['detail', 30],
        ['comments', 15],
        ['feed', 10],
        ['directory', 10],
        ['rating', 5],
    ]);
    const user = randomUser(data);

    switch (action) {
        case 'list':
            return listRecipes(data, user);
        case 'detail':
            return recipeDetail(data, user);
        case 'comments':
            return comments(data, user);
        case 'feed':
            return feed(data, user);
        case 'directory':
            return directory(data, user);
        default:
            return rating(data, user);
    }
}
