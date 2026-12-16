import { sleep } from 'k6';
import exec from 'k6/execution';
import { pick, request } from './helpers.js';
import { setup as prepare } from './setup.js';
import { teardown as cleanup } from './cleanup.js';
import { searchRecipes, getRecipe, getDishTypes, listPosts, login, createComment } from './scenarios.js';

// Для проверки счётчика читаем и комментируем одну и ту же карточку.
export function setup() {
  const data = prepare();
  return { ...data, recipeIds: [pick(data.recipeIds)] };
}

function waitForCount(recipeId, expected) {
  // Счётчик обновляется асинхронно через RabbitMQ. Время ожидания не входит в latency POST.
  for (let attempt = 0; attempt < 20; attempt++) {
    sleep(0.25);
    const response = request('GET', `/api/v1/recipes/${recipeId}`, { phase: 'verify' });
    if (response.json('data.comments_count') === expected) return;
  }
  throw new Error(`У рецепта ${recipeId} ожидалось комментариев: ${expected}`);
}

export default function (data) {
  try {
    const results = {
      search: searchRecipes(data),
      recipe: getRecipe(data),
      dish_types: getDishTypes(data),
      posts: listPosts(data),
      login: login(data),
      comment: createComment(data),
    };
    const failed = Object.keys(results).filter(key => !results[key]);
    if (failed.length) throw new Error(`Ошибка сценариев: ${failed.join(', ')}`);
    waitForCount(results.recipe.id, results.recipe.comments_count + 1);
    console.log('Все 6 сценариев прошли проверку. Счётчик комментариев обновился.');
  } catch (error) {
    exec.test.fail(error.message);
  }
}

export function teardown(data) {
  if (cleanup(data) !== 1) throw new Error('Ожидалось удаление одного тестового комментария');
  const id = data.recipeIds[0];
  const path = `/api/v1/recipes/${id}/comments?limit=1`;
  const total = request('GET', path, { phase: 'verify' }).json('pagination.total');
  waitForCount(id, total);
}
