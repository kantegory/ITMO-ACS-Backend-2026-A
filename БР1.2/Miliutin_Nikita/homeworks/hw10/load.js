import http from 'k6/http';
import { check } from 'k6';
import execution from 'k6/execution';

const baseUrl = (__ENV.BASE_URL || 'http://127.0.0.1:13006').replace(/\/+$/, '');
const profile = __ENV.PROFILE || 'smoke';
const workload = __ENV.WORKLOAD || 'catalog';

if (!['smoke', 'normal', 'elevated'].includes(profile)) {
  throw new Error('PROFILE must be smoke, normal or elevated');
}
if (!['catalog', 'booking'].includes(workload)) {
  throw new Error('WORKLOAD must be catalog or booking');
}
if (workload === 'booking' && !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl)) {
  throw new Error('Booking requires a test Gateway on http://127.0.0.1:<port>');
}

const restaurantId = __ENV.RESTAURANT_ID || '1';
const tableId = __ENV.TABLE_ID || '1';
const account = { email: __ENV.TEST_EMAIL, password: __ENV.TEST_PASSWORD };
if (workload === 'booking' && (!account.email || !account.password)) {
  throw new Error('Set TEST_EMAIL and TEST_PASSWORD for a test account');
}

const profiles = {
  catalog: {
    normal: { rate: 5, timeUnit: '1s', duration: '1m', preAllocatedVUs: 6 },
    elevated: { rate: 12, timeUnit: '1s', duration: '2m', preAllocatedVUs: 12 },
  },
  booking: {
    normal: { rate: 6, timeUnit: '1m', duration: '1m', preAllocatedVUs: 3 },
    elevated: { rate: 12, timeUnit: '1m', duration: '2m', preAllocatedVUs: 3 },
  },
};

const latency = workload === 'catalog' ? ['p(95)<500', 'p(99)<1000'] : ['p(95)<800', 'p(99)<1500'];

export const options = {
  scenarios: {
    [workload]: {
      exec: workload === 'catalog' ? 'catalog' : 'booking',
      gracefulStop: '12s',
      ...(profile === 'smoke'
        ? {
            executor: 'shared-iterations',
            vus: 1,
            iterations: workload === 'catalog' ? 3 : 1,
            maxDuration: '20s',
          }
        : { executor: 'constant-arrival-rate', ...profiles[workload][profile] }),
    },
  },
  summaryTrendStats: ['p(95)', 'p(99)'],
  thresholds: profile === 'smoke'
    ? { checks: ['rate==1'], dropped_iterations: ['count==0'] }
    : {
        http_req_duration: latency,
        http_req_failed: ['rate<0.01'],
        dropped_iterations: ['count==0'],
      },
};

const ok = http.expectedStatuses(200);
const created = http.expectedStatuses(201);

export function catalog() {
  const paths = [
    ['/api/restaurants', 'restaurants'],
    [`/api/restaurants/${restaurantId}`, 'restaurant'],
    [`/api/restaurants/${restaurantId}/tables`, 'tables'],
  ];
  const [path, name] = paths[execution.scenario.iterationInTest % paths.length];
  const response = http.get(baseUrl + path, {
    tags: { name },
    responseCallback: ok,
    redirects: 0,
    timeout: '3s',
  });
  check(response, { [`${name} HTTP 200`]: (r) => r.status === 200 });
}

export function booking() {
  const params = {
    headers: { 'Content-Type': 'application/json' },
    responseCallback: ok,
    redirects: 0,
    timeout: '3s',
  };
  const login = http.post(`${baseUrl}/api/auth/login`, JSON.stringify(account), {
    ...params,
    tags: { name: 'login' },
  });
  if (!check(login, { 'login HTTP 200': (r) => r.status === 200 })) {
    return;
  }
  const token = login.json('token');
  if (typeof token !== 'string' || token.length === 0) {
    execution.test.abort('Login response is missing a token');
  }

  params.headers.Authorization = `Bearer ${token}`;
  const startsAt = new Date(Date.now() + 86400000 + execution.scenario.iterationInTest);
  const reservation = http.post(`${baseUrl}/api/reservations`, JSON.stringify({
    restaurant_id: Number(restaurantId),
    table_id: Number(tableId),
    reservation_datetime: startsAt.toISOString(),
    guest_count: 1,
  }), {
    ...params,
    responseCallback: created,
    tags: { name: 'create_reservation' },
  });
  if (!check(reservation, { 'create reservation HTTP 201': (r) => r.status === 201 })) {
    return;
  }
  const id = reservation.json('reservation.id');
  if (!Number.isInteger(id) || id < 1) {
    execution.test.abort('Booking response is missing a valid reservation ID');
  }

  const cancelled = http.del(`${baseUrl}/api/reservations/${id}`, null, {
    ...params,
    tags: { name: 'cancel_reservation' },
  });
  check(cancelled, { 'cancel reservation HTTP 200': (r) => r.status === 200 });
}
