import { baseUrl, localUrl, request } from './helpers.js';

export { baseUrl };
const password = __ENV.HW10_PASSWORD || (baseUrl === localUrl ? 'hw10-local-only' : '');

function get(path, token) {
  return request('GET', path, { phase: 'setup', token });
}

function post(path, body, statuses, token) {
  return request('POST', path, { phase: 'setup', body, token, statuses });
}

function account(number) {
  const username = `hw10_cook_${number}`;
  const email = `${username}@example.test`;
  const registration = post('/api/v1/auth/register', {
    email, password, username, display_name: `Повар №${number}`,
  }, [201, 409]);
  // При совпадении email или username проверяем, что можем войти именно в этот аккаунт.
  const response = registration.status === 201
    ? registration
    : post('/api/v1/auth/login', { email, password });
  const token = response.json('data.access_token');
  if (!token) throw new Error(`Не получен JWT для ${username}`);
  return { username, email, password, token };
}

function catalog(path) {
  const items = get(`/api/v1/${path}`).json('data');
  return name => {
    const item = items.find(row => row.name === name);
    if (!item) throw new Error(`В справочнике ${path} нет значения ${name}`);
    return item.id;
  };
}

// Загружаем публикации один раз, чтобы после прерванного запуска добавить только недостающие.
function publicationWriter(resource) {
  const path = `/api/v1/${resource}`;
  const existing = new Map();
  for (let offset = 0; ; offset += 100) {
    const page = get(`${path}?limit=100&offset=${offset}`).json();
    for (const item of page.data) {
      existing.set(`${item.author.username}:${item.title}`, item.id);
    }
    if (page.data.length < 100 || offset + page.data.length >= page.pagination.total) break;
  }

  return (user, body) => {
    const key = `${user.username}:${body.title}`;
    if (!existing.has(key)) {
      const id = post(path, body, [201], user.token).json('data.id');
      if (!id) throw new Error(`Не получен ID публикации ${body.title}`);
      existing.set(key, id);
    }
    return existing.get(key);
  };
}

export function setup() {
  if (!password) throw new Error('Для другого стенда задайте HW10_PASSWORD');
  const health = get('/healthz').json();
  if (health.service !== 'gateway' || health.status !== 'ok') {
    throw new Error('Gateway RecipeHub не готов');
  }

  const dishes = [
    ['Томатный суп', 'Soup', 'Tomatoes', 'Измельчите томаты и прогрейте суп.'],
    ['Салат из томатов', 'Salad', 'Tomatoes', 'Нарежьте томаты и перемешайте.'],
    ['Спагетти', 'Main course', 'Spaghetti', 'Отварите спагетти до готовности.'],
    ['Омлет', 'Main course', 'Eggs', 'Взбейте яйца и обжарьте под крышкой.'],
    ['Сырные чипсы', 'Appetizer', 'Parmesan', 'Натрите сыр и запеките до золотистого цвета.'],
  ];
  const difficultyId = catalog('difficulties')('Easy');
  const tagId = catalog('tags')('quick');
  const dishTypeId = catalog('dish-types');
  const ingredientId = catalog('ingredients?limit=100');
  const recipes = dishes.map(([title, type, ingredient, step]) => ({
    title,
    dish_type_id: dishTypeId(type),
    difficulty_id: difficultyId,
    tag_ids: [tagId],
    steps: [{ step_number: 1, description: step }],
    ingredients: [{ ingredient_id: ingredientId(ingredient), quantity: 2 }],
  }));

  const ensureRecipe = publicationWriter('recipes');
  const ensurePost = publicationWriter('posts');
  const users = [];
  const recipeIds = [];
  const postIds = [];
  for (let i = 1; i <= 5; i++) {
    const user = account(i);
    users.push(user);
    for (const dish of recipes) {
      recipeIds.push(ensureRecipe(user, { ...dish, title: `HW10 · ${dish.title} · ${i}`, servings: i }));
    }
    postIds.push(ensurePost(user, {
      title: `HW10 · Быстрый ужин · ${i}`,
      content: `Сегодня готовлю ${recipes[i - 1].title.toLowerCase()}. Рецепт есть в моём профиле.`,
    }));
  }
  // Защищённый запрос также проверяет, что Engagement принимает выданный JWT.
  get('/api/v1/users/me/saved', users[0].token);
  return {
    users, recipeIds, postIds,
    dishTypeIds: [...new Set(recipes.map(r => r.dish_type_id))],
    filters: recipes.map(r => ({ search: r.title, dishTypeId: r.dish_type_id })),
    commentPrefix: `[hw10:${Date.now()}-${Math.random().toString(36).slice(2)}] `,
  };
}

// При самостоятельном запуске выводим только размеры наборов, без токенов.
export default function ({ users, recipeIds, postIds }) {
  console.log(`RecipeHub: пользователей ${users.length}, рецептов ${recipeIds.length}, постов ${postIds.length}`);
}
