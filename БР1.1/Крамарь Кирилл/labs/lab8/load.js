import http from 'k6/http';
import exec from 'k6/execution';
import { check, fail } from 'k6';
import { randomBytes } from 'k6/crypto';
import { Counter, Rate } from 'k6/metrics';

const base = (__ENV.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const profile = __ENV.PROFILE || 'smoke';
const requests = new Counter('api_requests');
const errors = new Rate('api_errors');
const profiles = {
  smoke: { executor: 'shared-iterations', vus: 1, iterations: 5, maxDuration: '2m' },
  baseline: { executor: 'constant-arrival-rate', rate: 2, timeUnit: '1s', duration: '5m', preAllocatedVUs: 8, maxVUs: 16 },
  peak: { executor: 'ramping-arrival-rate', startRate: 1, timeUnit: '1s', preAllocatedVUs: 12, maxVUs: 24,
    stages: [{ duration: '2m', target: 4 }, { duration: '3m', target: 4 }, { duration: '2m', target: 1 }] },
};
if (!Object.prototype.hasOwnProperty.call(profiles, profile)) throw new Error('PROFILE: smoke, baseline или peak');

const thresholds = { checks: ['rate==1'] };
if (profile === 'smoke') {
  thresholds.api_requests = ['count==12'];
} else {
  delete thresholds.checks;
  thresholds.api_errors = ['rate<0.01'];
  thresholds['http_req_duration{phase:load}'] = ['p(95)<500', 'p(99)<1000'];
  thresholds.dropped_iterations = ['count==0'];
  if (profile === 'baseline') thresholds.api_requests = ['rate>=4.5'];
}
export const options = {
  scenarios: { recipes: profiles[profile] }, thresholds,
  summaryTrendStats: ['avg', 'p(95)', 'p(99)', 'max'],
  // Stable route names keep per-recipe IDs out of time-series labels.
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response'],
};
function send(method, path, name, status, body, token, valid, phase = 'load') {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const tags = { name, phase };
  const res = http.request(method, base + path, body == null ? null : JSON.stringify(body),
    { headers, tags, timeout: '8s', redirects: 0 });
  let ok = res.status === status;
  if (ok && valid) {
    try { ok = Boolean(valid(res.json())); } catch (_) { ok = false; }
  }
  check(res, { [name]: () => ok }, tags);
  if (phase === 'load') {
    requests.add(1, tags);
    errors.add(!ok, tags);
  }
  if (!ok) fail(name + ': получен HTTP ' + res.status + ', ожидался ' + status + ' и корректное тело');
  return res;
}
const auth = '/api/v1/auth/';
const recipes = '/api/v1/recipes';
export function setup() {
  const id = Array.from(new Uint8Array(randomBytes(12)), x => x.toString(16).padStart(2, '0')).join('');
  const user = { username: 'load_' + id, password: id + 'Aa9' };
  send('POST', auth + 'register', 'register', 201, { ...user, email: user.username + '@example.test' }, null, null, 'setup');
  const login = send('POST', auth + 'login', 'setup-login', 200, user, null, x => x.accessToken, 'setup');
  return { user, token: login.json('accessToken') };
}
export default function (data) {
  const slot = exec.scenario.iterationInTest % 5;
  if (slot < 3) {
    send('GET', recipes + '?page=1&size=10', 'catalog', 200, null, data.token, x => Array.isArray(x.items));
    send('GET', '/api/v1/reference-data/categories', 'categories', 200, null, data.token, x => Array.isArray(x));
  } else if (slot === 3) {
    const login = send('POST', auth + 'login', 'login', 200, data.user, null, x => x.accessToken);
    send('GET', '/api/v1/users/me', 'profile', 200, null, login.json('accessToken'), x => x.username === data.user.username);
  } else {
    const title = 'ДЗ10: рецепт ' + exec.scenario.iterationInTest;
    const recipe = { title, description: 'Пробный рецепт', categoryId: 1, difficultyId: 1,
      cookingTimeMinutes: 10, servings: 1, ingredients: [{ ingredientId: 1, quantity: 100, unit: 'г' }],
      steps: [{ stepNumber: 1, description: 'Смешать ингредиенты' }], media: [] };
    const created = send('POST', recipes, 'create', 201, recipe, data.token, x => Number(x.id) > 0);
    const path = recipes + '/' + created.json('id');
    try {
      send('POST', path + '/comments', 'comment', 201, { content: 'Проверка ДЗ10' }, data.token, x => x.content === 'Проверка ДЗ10');
      send('GET', path + '/comments', 'comments', 200, null, data.token, x => x.items.some(c => c.content === 'Проверка ДЗ10'));
    } finally {
      send('DELETE', path, 'delete', 204, null, data.token);
    }
  }
}
