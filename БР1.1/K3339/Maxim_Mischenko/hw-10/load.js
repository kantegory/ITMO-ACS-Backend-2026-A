import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Rate, Trend } from 'k6/metrics';

const baseUrl = (__ENV.BASE_URL || '').replace(/\/+$/, '');
const profile = __ENV.PROFILE || 'smoke';

function integerEnv(name, fallback, min, max) {
  const value = Number(__ENV[name] || fallback);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

const loadRps = integerEnv('LOAD_RPS', 20, 1, 200);
const peakRps = integerEnv('PEAK_RPS', 80, 4, 200);
const fastStart = __ENV.FAST_START === '1';
const demoBookings = profile === 'stress' && fastStart;
const demoRps = 36;
const scenarios = {
  smoke: {
    executor: 'constant-arrival-rate', rate: 2, timeUnit: '1s', duration: '20s',
    preAllocatedVUs: 5, maxVUs: 10,
  },
  load: {
    executor: 'constant-arrival-rate', rate: loadRps, timeUnit: '1s', duration: '3m',
    preAllocatedVUs: Math.max(10, loadRps), maxVUs: Math.max(20, loadRps * 2),
  },
  stress: {
    executor: 'ramping-arrival-rate',
    timeUnit: '1s',
    startRate: fastStart ? demoRps : 1,
    preAllocatedVUs: fastStart ? demoRps : peakRps,
    maxVUs: (fastStart ? demoRps : peakRps) * 2,
    stages: fastStart ? [
      { duration: '75s', target: demoRps },
      { duration: '15s', target: 0 },
    ] : [
      { duration: '15s', target: Math.round(peakRps / 4) },
      { duration: '1m45s', target: Math.round(peakRps / 4) },
      { duration: '15s', target: Math.round(peakRps / 2) },
      { duration: '1m45s', target: Math.round(peakRps / 2) },
      { duration: '15s', target: peakRps },
      { duration: '2m45s', target: peakRps },
      { duration: '30s', target: 0 },
    ],
  },
  booking: {
    executor: 'shared-iterations', vus: 1, iterations: integerEnv('BOOKING_ITERATIONS', 1, 1, 20),
    maxDuration: '2m', exec: 'writeBooking',
  },
};

if (!Object.prototype.hasOwnProperty.call(scenarios, profile)) {
  throw new Error('PROFILE must be smoke, load, stress or booking');
}

export const options = {
  scenarios: { [profile]: scenarios[profile] },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    [`http_req_duration{scenario:${profile}}`]: ['p(95)<500', 'p(99)<1000'],
    [`http_req_failed{scenario:${profile}}`]: ['rate<0.01'],
    [`checks{scenario:${profile}}`]: ['rate>0.99'],
    ...(profile === 'booking' ? {} : { dropped_iterations: ['count==0'] }),
  },
};

const email = __ENV.TEST_EMAIL;
const password = __ENV.TEST_PASSWORD;
const restaurantId = integerEnv('RESTAURANT_ID', 1, 1, 2147483647);
const tableId = integerEnv('TABLE_ID', 1, 1, 2147483647);
const bookingDate = __ENV.BOOKING_DATE;
const api = '/api/v1';
const restaurantsPath = `${api}/catalog/restaurants`;
const restaurantPath = `${restaurantsPath}/${restaurantId}`;
const bookingsPath = `${api}/bookings`;
const loginPath = `${api}/auth/login`;
const gatewayLatency = new Trend('gateway_latency', true);
const gatewayErrors = new Rate('gateway_errors');

function request(method, path, operation, status, body, token, responseType = 'none') {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return http.request(method, baseUrl + path, body === undefined ? null : JSON.stringify(body), {
    headers,
    tags: { name: operation },
    timeout: '5s',
    redirects: 0,
    responseType,
    responseCallback: http.expectedStatuses(status),
  });
}

function expectStatus(response, operation, status) {
  const passed = check(response, { [`${operation} returns ${status}`]: (r) => r.status === status });
  gatewayLatency.add(response.timings.duration);
  gatewayErrors.add(!passed);
  return passed;
}

export function setup() {
  if (!/^https?:\/\/[^/?#\s]+$/.test(baseUrl)) throw new Error('Set BASE_URL to the test gateway origin');
  if (!email || !password) throw new Error('Set TEST_EMAIL and TEST_PASSWORD for an existing test guest');
  if (profile === 'booking' && !/^\d{4}-\d{2}-\d{2}$/.test(bookingDate || '')) {
    throw new Error('Set BOOKING_DATE to the first free date for the test table (YYYY-MM-DD)');
  }

  const login = request('POST', loginPath, 'auth.login.setup', 200, { email, password }, undefined, 'text');
  if (login.status !== 200 || !login.json('access_token')) {
    throw new Error(`Setup login failed with HTTP ${login.status}`);
  }
  const restaurant = request('GET', restaurantPath, 'catalog.restaurant.setup', 200);
  if (restaurant.status !== 200) throw new Error(`Restaurant fixture unavailable (HTTP ${restaurant.status})`);
  if (profile === 'booking' || demoBookings) {
    const tables = request('GET', `${restaurantPath}/tables?capacity=2`, 'catalog.tables.setup', 200, undefined, undefined, 'text');
    if (tables.status !== 200 || !tables.json().some((table) => table.id === tableId)) {
      throw new Error('TABLE_ID must belong to RESTAURANT_ID and seat at least 2 guests');
    }
  }
  const bookingDay = new Date();
  bookingDay.setUTCHours(0, 0, 0, 0);
  bookingDay.setUTCDate(bookingDay.getUTCDate() + 30 + Math.floor(Math.random() * 3650));
  return { token: login.json('access_token'), bookingDay: bookingDay.toISOString().slice(0, 10) };
}

const operations = [
  { path: `${restaurantsPath}?limit=20&sort_by=rating_desc`, name: 'catalog.list' },
  { path: restaurantPath, name: 'catalog.restaurant' },
  { path: `${restaurantPath}/menu`, name: 'catalog.menu' },
  { path: `${restaurantPath}/tables?capacity=2`, name: 'catalog.tables' },
  { path: `${api}/restaurants/${restaurantId}/reviews`, name: 'review.list' },
  { path: bookingsPath, name: 'booking.list', authenticated: true },
  { path: loginPath, name: 'auth.login', method: 'POST' },
  { path: bookingsPath, name: 'booking.create', method: 'POST', authenticated: true, status: 201 },
];

const routeMix = [0, 1, 0, 4, 2, 0, 5, 1, 3, 0, 4, 1, 0, 5, 2, 6, 3, 1, 4, demoBookings ? 7 : 0];

function bookingPayload(day, startTime, endTime) {
  return {
    restaurant_id: restaurantId, table_id: tableId, booking_date: day,
    start_time: startTime, end_time: endTime, guests_count: 2,
  };
}

function demoBookingPayload(day, slot) {
  const slotsPerDay = 144;
  const slotStart = new Date(`${day}T08:00:00Z`);
  slotStart.setUTCDate(slotStart.getUTCDate() + Math.floor(slot / slotsPerDay));
  slotStart.setUTCMinutes(slotStart.getUTCMinutes() + 5 * (slot % slotsPerDay));
  const slotEnd = new Date(slotStart.getTime() + 5 * 60 * 1000);
  const start = slotStart.toISOString();
  return bookingPayload(start.slice(0, 10), start.slice(11, 16), slotEnd.toISOString().slice(11, 16));
}

export default function mixedTraffic({ token, bookingDay }) {
  const iteration = exec.scenario.iterationInTest;
  const operation = operations[routeMix[iteration % routeMix.length]];
  let body;
  if (operation.name === 'auth.login') body = { email, password };
  if (operation.name === 'booking.create') {
    body = demoBookingPayload(bookingDay, Math.floor(iteration / routeMix.length));
  }
  const status = operation.status || 200;
  const response = request(
    operation.method || 'GET', operation.path, operation.name, status,
    body, operation.authenticated ? token : undefined,
  );
  expectStatus(response, operation.name, status);
}

export function writeBooking({ token }) {
  const date = new Date(`${bookingDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== bookingDate) {
    throw new Error('BOOKING_DATE must be a valid calendar date');
  }
  date.setUTCDate(date.getUTCDate() + exec.scenario.iterationInTest);
  const day = date.toISOString().slice(0, 10);
  const availability = request(
    'GET', `${restaurantPath}/tables?capacity=2&date=${day}&startTime=18:00&endTime=19:00`,
    'catalog.availability', 200, undefined, undefined, 'text',
  );
  if (!expectStatus(availability, 'catalog.availability', 200)) return;
  const free = availability.json().some((table) => table.id === tableId);
  if (!check(free, { 'fixture table is available': (available) => available })) return;

  const response = request(
    'POST', bookingsPath, 'booking.create', 201,
    bookingPayload(day, '18:00', '19:00'), token, 'text',
  );
  if (!expectStatus(response, 'booking.create', 201)) return;
  const bookingId = response.json('id');
  const list = request('GET', bookingsPath, 'booking.list', 200, undefined, token, 'text');
  if (!expectStatus(list, 'booking.list', 200)) return;
  check(list, { 'created booking appears in the list': (r) => r.json().some((booking) => booking.id === bookingId) });
}
