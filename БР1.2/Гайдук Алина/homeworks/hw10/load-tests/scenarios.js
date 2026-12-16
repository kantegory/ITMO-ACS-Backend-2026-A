import { check } from 'k6';
import { Rate } from 'k6/metrics';
import { pick, request } from './helpers.js';

// Один результат на запрос, даже если одновременно неверны и статус, и тело.
const operationFailed = new Rate('operation_failed');

function measure(endpoint, method, path, validate, { status = 200, body, token } = {}) {
  const tags = { phase: 'workload', endpoint };
  const response = request(method, `/api/v1${path}`, { ...tags, body, token, statuses: [status] });
  let payload;
  try {
    payload = response.json();
  } catch {
    // При таймауте или HTML-ответе прокси проверка JSON должна завершиться ошибкой.
    payload = null;
  }
  const ok = check(response, {
    [`${endpoint}: HTTP ${status}`]: r => r.status === status,
    [`${endpoint}: содержимое ответа`]: () => !!payload?.data && validate(payload.data, payload.pagination),
  }, tags);
  operationFailed.add(!ok, tags);
  return ok ? payload.data : null;
}

const isId = value => Number.isInteger(value) && value > 0;
const hasText = value => typeof value === 'string' && value.trim().length > 0;
const nonempty = items => Array.isArray(items) && items.length > 0;

function validPage(items, page) {
  return nonempty(items) && page?.limit === 20 && page.offset === 0 &&
    Number.isInteger(page.total) && items.length === Math.min(page.total, page.limit);
}

export function searchRecipes({ filters }) {
  const { search, dishTypeId } = pick(filters);
  const path = `/recipes?search=${encodeURIComponent(search)}&dish_type_id=${dishTypeId}&limit=20&offset=0`;
  return measure('search', 'GET', path, (items, page) =>
    validPage(items, page) && items.every(item => isId(item?.id) &&
      item.dish_type_id === dishTypeId && hasText(item.title) &&
      item.title.toLowerCase().includes(search.toLowerCase())));
}

export function getRecipe({ recipeIds, users }) {
  const id = pick(recipeIds);
  return measure('recipe', 'GET', `/recipes/${id}`, item =>
    item.id === id && hasText(item.title) && hasText(item.author?.username) &&
    nonempty(item.steps) && hasText(item.steps[0]?.description) &&
    nonempty(item.ingredients) && isId(item.ingredients[0]?.ingredient_id) &&
    Number.isInteger(item.comments_count) && item.comments_count >= 0,
  { token: pick(users).token });
}

export function getDishTypes({ dishTypeIds }) {
  return measure('dish_types', 'GET', '/dish-types', items =>
    nonempty(items) && items.every(item => isId(item?.id) && hasText(item.name)) &&
    dishTypeIds.every(id => items.some(item => item.id === id)));
}

export function listPosts() {
  return measure('posts', 'GET', '/posts?limit=20&offset=0', (items, page) =>
    validPage(items, page) && items.every(item => isId(item?.id) &&
      hasText(item.title) && hasText(item.content) && hasText(item.author?.username)));
}

export function login({ users }) {
  const { email, password } = pick(users);
  return measure('login', 'POST', '/auth/login', pair =>
    hasText(pair.access_token) && hasText(pair.refresh_token) &&
    Number.isInteger(pair.expires_in) && pair.expires_in > 0,
  { body: { email, password } });
}

export function createComment({ recipeIds, users, commentPrefix }) {
  const user = pick(users);
  const content = `${commentPrefix}Спасибо за рецепт! ${__VU}-${__ITER}`;
  return measure('comment', 'POST', `/recipes/${pick(recipeIds)}/comments`, item =>
    isId(item.id) && item.content === content && item.author?.username === user.username &&
    item.parent_comment_id === null,
  { status: 201, body: { content }, token: user.token });
}
