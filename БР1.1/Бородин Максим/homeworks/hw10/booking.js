import { check, fail } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';

const base = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const profile = __ENV.PROFILE || 'smoke';
const profiles = {
  smoke: { executor: 'per-vu-iterations', vus: 1, iterations: 3, maxDuration: '1m' },
  load: {
    executor: 'constant-arrival-rate', rate: 3, timeUnit: '1s', duration: __ENV.LOAD_DURATION || '3m',
    preAllocatedVUs: 12, maxVUs: 30,
  },
  stress: {
    executor: 'ramping-arrival-rate', startRate: 3, timeUnit: '1s',
    preAllocatedVUs: 40, maxVUs: 90,
    stages: [
      { duration: '30s', target: 6 }, { duration: '1m', target: 6 },
      { duration: '30s', target: 10 }, { duration: '1m', target: 10 },
      { duration: '30s', target: 15 }, { duration: '1m', target: 15 },
      { duration: '30s', target: 0 },
    ],
  },
};
if (!profiles[profile]) throw new Error('PROFILE: smoke, load, stress');

const thresholds = {
  checks: ['rate==1'],
  dropped_iterations: ['count==0'],
  'http_req_duration{kind:read}': ['p(95)<250', 'p(99)<600'],
  'http_req_duration{kind:login}': ['p(95)<400', 'p(99)<800'],
  'http_req_duration{kind:write}': ['p(95)<1300', 'p(99)<2000'],
};
for (const [kind, requests] of Object.entries({ read: 7, login: 1, write: 2 })) {
  thresholds['http_req_failed{kind:' + kind + '}'] = ['rate<0.01'];
  thresholds['http_reqs{kind:' + kind + '}'] = profile === 'load'
    ? ['rate>=' + (requests * profiles.load.rate * 0.95).toFixed(2)]
    : ['count>=' + requests * 3];
}

export const options = {
  scenarios: { [profile]: profiles[profile] },
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'p(95)', 'p(99)', 'max'],
};

function request(kind, name, path, expected, validate, token, payload) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = http.request(payload ? 'POST' : 'GET', base + path,
    payload ? JSON.stringify(payload) : null, {
      headers, timeout: '8s', redirects: 0, tags: { kind, name },
      responseCallback: http.expectedStatuses(expected),
    });
  let body;
  if (response.status === expected) {
    try { body = response.json(); } catch (_) { /* Проверка ниже зафиксирует ошибку JSON. */ }
  }
  if (!check(body, { [name]: value => Boolean(value && validate(value)) })) {
    fail(name + ' — ошибка статуса или тела ответа, HTTP ' + response.status);
  }
  return body;
}

export function setup() {
  const credentials = {
    email: 'k6-' + Date.now() + '@example.test',
    password: 'tmp-' + Math.random().toString(36).slice(2),
  };
  const user = request('setup', 'register', '/register', 201, u => u.id && u.role === 'user', null, credentials);
  let restaurant = __ENV.RESTAURANT_ID;
  if (!restaurant) {
    restaurant = request('setup', 'select restaurant', '/restaurants?limit=1', 200,
      r => r.items?.[0]?.id).items[0].id;
  }
  return { credentials, userId: user.id, restaurant, start: Date.now() + 86400000 };
}

function clock(minutes) {
  const pad = n => String(n).padStart(2, '0');
  return pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
}

export default function (data) {
  const { restaurant, credentials, userId } = data;
  const path = '/restaurants/' + restaurant;
  const items = r => Array.isArray(r.items);
  request('read', 'catalog', '/restaurants?limit=20', 200, r => items(r) && r.total > 0);
  request('read', 'restaurant', path, 200, r => r.id === restaurant);
  request('read', 'menu', path + '/menu', 200, items);
  request('read', 'reviews', path + '/reviews?limit=10', 200, items);
  const { token } = request('login', 'login', '/login', 200, r => r.token, null, credentials);
  request('read', 'profile', '/profile', 200, u => u.id === userId, token);

  // У параллельных итераций разные интервалы. На каждый день приходится 24 слота.
  const i = exec.scenario.iterationInTest;
  const date = new Date(data.start + Math.floor(i / 24) * 86400000).toISOString().slice(0, 10);
  const from = clock(600 + i % 24 * 30);
  const to = clock(630 + i % 24 * 30);
  const query = '?date=' + date + '&time_from=' + from + '&time_to=' + to + '&guests=2';
  const available = t => t.is_available && t.capacity >= 2 && t.restaurant_id === restaurant;
  const { tables } = request('read', 'availability', path + '/tables/availability' + query,
    200, r => Array.isArray(r.tables) && r.tables.some(available));
  const tableId = tables.find(available).id;
  const booking = request('write', 'create booking', '/bookings', 201,
    b => b.id && b.user_id === userId && b.table_id === tableId && b.status === 'pending', token, {
      table_id: tableId, booked_date: date, time_from: from, time_to: to, guests_count: 2,
    });
  try {
    request('read', 'my bookings', '/bookings/my?limit=20', 200,
      r => items(r) && r.total > 0 && r.items[0]?.user_id === userId, token);
  } finally {
    request('write', 'cancel booking', '/bookings/' + booking.id + '/cancel', 200,
      r => r.status === 'cancelled', token, {});
  }
}
