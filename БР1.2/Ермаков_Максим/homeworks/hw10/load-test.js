import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Rate } from 'k6/metrics';

const profile = __ENV.PROFILE || 'smoke';
const origin = (__ENV.BASE_URL || '').replace(/\/$/, '');
const restaurantId = __ENV.RESTAURANT_ID;
const city = __ENV.RESTAURANT_CITY;
const email = __ENV.TEST_EMAIL;
const password = __ENV.TEST_PASSWORD;
const testCloud = 'https://31-76-75-202.sslip.io';
const isLoopback = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);

if (!['smoke', 'load', 'stress'].includes(profile)) {
  throw new Error('PROFILE must be smoke, load or stress');
}
if (!isLoopback && origin !== testCloud) {
  throw new Error('BASE_URL must point to the course stand or localhost');
}
if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(restaurantId || '') || !city) {
  throw new Error('Set RESTAURANT_ID and RESTAURANT_CITY for the dedicated test restaurant');
}
if (profile !== 'stress' && (!email || !password)) {
  throw new Error('Set TEST_EMAIL and TEST_PASSWORD for a test user');
}

const api = `${origin}/api/v1`;
const restaurant = `/restaurants/${restaurantId}`;
const day = 86400000;
const probeDate = new Date(Date.now() + 6 * day).toISOString().slice(0, 10);
const bookingDate = new Date(Date.now() + 7 * day);
const runId = `HW10-${new Date().toISOString()}`;
const operationFailed = new Rate('operation_failed');

const endpoints = {
  search: { name: 'GET /restaurants', p95: 550, p99: 900 },
  card: { name: 'GET /restaurants/{id}', p95: 650, p99: 1200 },
  availability: { name: 'GET /restaurants/{id}/availability', p95: 550, p99: 1000 },
  menu: { name: 'GET /restaurants/{id}/menu', p95: 500, p99: 1000 },
  reviews: { name: 'GET /restaurants/{id}/reviews', p95: 550, p99: 1100 },
  profile: { name: 'GET /users/me', p95: 550, p99: 1100 },
  history: { name: 'GET /reservations', p95: 800, p99: 1500 },
  login: { name: 'POST /auth/login', p95: 900, p99: 1600 },
  create: { name: 'POST /reservations', p95: 800, p99: 1500 },
  cancel: { name: 'POST /reservations/{id}/cancel', p95: 800, p99: 1500 },
};

function arrivalRate(func, rate, timeUnit, preAllocatedVUs) {
  return {
    executor: 'constant-arrival-rate', exec: func, rate, timeUnit,
    duration: '5m', preAllocatedVUs, gracefulStop: '15s',
  };
}

const scenarios = {
  smoke: {
    smoke: { executor: 'shared-iterations', vus: 1, iterations: 1, maxDuration: '45s' },
  },
  load: {
    browse: arrivalRate('browse', 8, '1s', 16),
    account: arrivalRate('account', 1, '1s', 4),
    sign_in: arrivalRate('signIn', 24, '1m', 3),
    book: arrivalRate('book', 18, '1m', 4),
  },
  stress: {
    browse_steps: {
      executor: 'ramping-arrival-rate',
      exec: 'browse',
      startRate: 8,
      timeUnit: '1s',
      preAllocatedVUs: 32,
      maxVUs: 48,
      gracefulStop: '15s',
      stages: [
        { duration: '2m', target: 8 },
        { duration: '15s', target: 16 },
        { duration: '2m', target: 16 },
        { duration: '15s', target: 24 },
        { duration: '2m', target: 24 },
        { duration: '15s', target: 32 },
        { duration: '4m', target: 32 },
        { duration: '15s', target: 0 },
      ],
    },
  },
};

function thresholdsForProfile() {
  const limits = { dropped_iterations: ['count==0'] };
  if (profile === 'smoke') {
    limits.checks = ['rate==1'];
    limits.operation_failed = ['rate==0'];
  }
  if (profile === 'load') {
    limits.operation_failed = ['rate<0.01'];
    limits['http_reqs{scenario:browse}'] = ['count>=2280'];
    limits['http_reqs{scenario:account}'] = ['count>=285'];
    limits['http_reqs{scenario:sign_in}'] = ['count>=114'];
    limits['http_reqs{scenario:book}'] = ['count>=171'];
    for (const { name, p95, p99 } of Object.values(endpoints)) {
      limits[`http_req_duration{name:${name}}`] = [`p(95)<${p95}`, `p(99)<${p99}`];
      limits[`operation_failed{name:${name}}`] = ['rate<0.01'];
    }
  }
  if (profile === 'stress') {
    limits.operation_failed = [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '30s' }];
    for (const { name, p95, p99 } of [endpoints.search, endpoints.card, endpoints.availability, endpoints.menu, endpoints.reviews]) {
      limits[`http_req_duration{name:${name}}`] = [`p(95)<${p95}`, `p(99)<${p99}`];
    }
  }
  return limits;
}

export const options = {
  scenarios: scenarios[profile],
  thresholds: thresholdsForProfile(),
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max', 'count'],
  // Suppress raw URLs as metric labels. Group requests by the stable name instead.
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response', 'error_code'],
  setupTimeout: '20s',
  maxRedirects: 0,
};

function params(name, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers, tags: { name }, timeout: '5s' };
}

function bodyOf(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function measure(response, name, status, validate) {
  const body = bodyOf(response);
  const data = body?.data;
  const passed = check(response, {
    [`${name} → expected status and body`]: (r) => r.status === status && validate(data, body),
  });
  operationFailed.add(!passed, { name });
  return passed ? data : null;
}

function readSearch() {
  const { name } = endpoints.search;
  const query = `?city=${encodeURIComponent(city)}&limit=20`;
  return measure(http.get(`${api}/restaurants${query}`, params(name)), name, 200,
    (data) => Array.isArray(data) && data.some((entry) => entry.id === restaurantId));
}

function readCard() {
  const { name } = endpoints.card;
  return measure(http.get(api + restaurant, params(name)), name, 200,
    (data) => data?.id === restaurantId && Array.isArray(data.menu) &&
      Array.isArray(data.tables) && typeof data.reviewsSummary?.totalReviews === 'number');
}

function availabilityPath(date, time) {
  return `${restaurant}/availability?reservationDate=${date}&reservationTime=${encodeURIComponent(time)}&guestsCount=2`;
}

function readAvailability() {
  const { name } = endpoints.availability;
  return measure(http.get(api + availabilityPath(probeDate, '18:30'), params(name)), name, 200,
    (data) => Array.isArray(data) && data.some((table) => table.capacity >= 2));
}

function login(name) {
  return http.post(`${api}/auth/login`, JSON.stringify({ email, password }), params(name));
}

function regularUser(data) {
  return data?.user?.role === 'USER' && typeof data.tokens?.accessToken === 'string' &&
    data.tokens.accessToken.length > 0;
}

export function setup() {
  if (profile === 'stress') return {};
  const response = login('setup login');
  const data = bodyOf(response)?.data;
  if (response.status !== 200 || !regularUser(data)) {
    throw new Error(`Setup login failed (HTTP ${response.status}); check the test account and its role`);
  }
  const slot = http.get(api + availabilityPath(probeDate, '18:30'), params('setup availability'));
  const tables = bodyOf(slot)?.data;
  const table = Array.isArray(tables) && tables.find((candidate) => candidate.capacity >= 2);
  if (slot.status !== 200 || !table?.id) {
    throw new Error(`No suitable table in the test restaurant (HTTP ${slot.status})`);
  }
  return { token: data.tokens.accessToken, tableId: table.id, bookingStart: bookingDate.getTime(), runId };
}

export function signIn() {
  const { name } = endpoints.login;
  measure(login(name), name, 200, regularUser);
}

function readMenu() {
  const { name } = endpoints.menu;
  const response = http.get(api + restaurant + '/menu', params(name));
  return measure(response, name, 200,
    (data, body) => body?.restaurantId === restaurantId && Array.isArray(data));
}

function readReviews() {
  const { name } = endpoints.reviews;
  const response = http.get(api + restaurant + '/reviews?limit=10', params(name));
  return measure(response, name, 200,
    (data, body) => Array.isArray(data) && body?.meta?.page === 1);
}

function readProfile(token) {
  const { name } = endpoints.profile;
  const response = http.get(api + '/users/me', params(name, token));
  return measure(response, name, 200, (data) => data?.email === email && data.role === 'USER');
}

function readHistory(token, cancelledId) {
  const { name } = endpoints.history;
  const response = http.get(api + '/reservations?limit=5', params(name, token));
  return measure(response, name, 200, (data, body) =>
    Array.isArray(data) && body?.meta?.page === 1 &&
    (!cancelledId || data.some((entry) => entry.id === cancelledId && entry.status === 'CANCELLED')));
}

// Twenty iterations keep the planned proportions exact across the five reads.
const browsingReads = [
  readSearch, readCard, readAvailability, readMenu, readReviews,
  readSearch, readCard, readAvailability, readMenu, readReviews,
  readSearch, readCard, readAvailability, readMenu, readSearch,
  readSearch, readCard, readSearch, readCard, readSearch,
];

export function browse() {
  browsingReads[exec.scenario.iterationInTest % browsingReads.length]();
}

export function account({ token }) {
  if (exec.scenario.iterationInTest % 2 === 0) readProfile(token);
  else readHistory(token);
}

function slotFor(index, start) {
  const reservationDate = new Date(start + Math.floor(index / 48) * day).toISOString().slice(0, 10);
  const minutes = 12 * 60 + (index % 48) * 10;
  const reservationTime = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return { reservationDate, reservationTime };
}

export function book({ token, tableId, bookingStart, runId }) {
  const slot = slotFor(exec.scenario.iterationInTest, bookingStart);
  const payload = JSON.stringify({ tableId, restaurantId, ...slot, guestsCount: 2, comment: runId });
  const create = http.post(`${api}/reservations`, payload, params(endpoints.create.name, token));
  const created = measure(create, endpoints.create.name, 201,
    (data) => data?.status === 'PENDING' && Boolean(data.id));
  const id = created?.id || (create.status === 201 ? bodyOf(create)?.data?.id : null);
  if (!id) return;

  const cancel = http.post(`${api}/reservations/${id}/cancel`, '{}', params(endpoints.cancel.name, token));
  const cancelled = measure(cancel, endpoints.cancel.name, 200,
    (data) => data?.status === 'CANCELLED' && data.id === id);
  return cancelled?.id;
}

export default function smoke(data) {
  readSearch();
  readCard();
  readAvailability();
  readMenu();
  readReviews();
  signIn();
  readProfile(data.token);
  const cancelledId = book(data);
  readHistory(data.token, cancelledId);
}
