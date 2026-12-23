import http from 'k6/http';
import { scenario } from 'k6/execution';

const workload = __ENV.WORKLOAD || 'catalog';
const profile = __ENV.PROFILE || 'smoke';
const baseUrl = __ENV.BASE_URL || 'http://127.0.0.1:13006';
const booking = workload === 'booking';

if (workload !== 'catalog' && !booking) {
  throw new Error('WORKLOAD: catalog или booking');
}
if (booking && (!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl) || !__ENV.TEST_EMAIL || !__ENV.TEST_PASSWORD)) {
  throw new Error('Для бронирования укажите локальный тестовый Gateway, TEST_EMAIL и TEST_PASSWORD');
}

const load = {
  executor: 'constant-arrival-rate',
  timeUnit: booking ? '1m' : '1s',
  preAllocatedVUs: booking ? 3 : 12,
};
const profiles = {
  smoke: { executor: 'shared-iterations', vus: 1, iterations: booking ? 1 : 3 },
  normal: { ...load, rate: booking ? 6 : 5, duration: '1m' },
  elevated: { ...load, rate: 12, duration: '2m' },
};
if (!Object.hasOwn(profiles, profile)) {
  throw new Error('PROFILE: smoke, normal или elevated');
}

export const options = {
  scenarios: { [workload]: profiles[profile] },
  maxRedirects: 0,
  // ID каждой брони уникален, поэтому в Prometheus отправляем имя запроса без URL.
  systemTags: ['scenario', 'method', 'name', 'status', 'expected_response'],
  summaryTrendStats: ['p(95)', 'p(99)'],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    dropped_iterations: ['count==0'],
    ...(profile === 'smoke' ? {} : {
      http_req_duration: booking ? ['p(95)<800', 'p(99)<1500'] : ['p(95)<500', 'p(99)<1000'],
    }),
  },
};

http.setResponseCallback(http.expectedStatuses(200));
const created = http.expectedStatuses(201);
const catalogPaths = ['/api/restaurants', '/api/restaurants/1', '/api/restaurants/1/tables'];
const timeout = '3s';

export default function () {
  const iteration = scenario.iterationInTest;
  if (!booking) {
    http.get(baseUrl + catalogPaths[iteration % catalogPaths.length], { timeout });
    return;
  }

  const headers = { 'Content-Type': 'application/json' };
  const login = http.post(baseUrl + '/api/auth/login', JSON.stringify({
    email: __ENV.TEST_EMAIL,
    password: __ENV.TEST_PASSWORD,
  }), { headers, timeout });
  if (login.status !== 200) return;

  headers.Authorization = 'Bearer ' + login.json('token');
  const reservation = http.post(baseUrl + '/api/reservations', JSON.stringify({
    restaurant_id: 1,
    table_id: 1,
    reservation_datetime: new Date(Date.now() + 86400000 + iteration).toISOString(),
    guest_count: 1,
  }), { headers, timeout, responseCallback: created });
  if (reservation.status !== 201) return;

  http.del(baseUrl + '/api/reservations/' + reservation.json('reservation.id'), null, {
    headers,
    timeout,
    tags: { name: '/api/reservations/:id' },
  });
}
