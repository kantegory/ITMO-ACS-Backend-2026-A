// ДЗ10: профили нагрузки и целевые SLO.
// Профиль выбирается переменной окружения: k6 run -e PROFILE=load rental.js

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
export const PROFILE = __ENV.PROFILE || 'smoke';

// SLO (см. отчёт): доля ошибок < 1%, задержки — по типу операции
export const SLO = {
  read:  { p95: 200, p99: 500 },   // список/карточка объекта, мои бронирования
  write: { p95: 400, p99: 800 },   // бронирование, избранное
  auth:  { p95: 500, p99: 1000 },  // вход: bcrypt намеренно медленный
  errorRate: 0.01,
};

const thresholds = {
  http_req_failed: [`rate<${SLO.errorRate}`],
  checks: ['rate>0.99'],
  'http_req_duration{kind:read}':  [`p(95)<${SLO.read.p95}`,  `p(99)<${SLO.read.p99}`],
  'http_req_duration{kind:write}': [`p(95)<${SLO.write.p95}`, `p(99)<${SLO.write.p99}`],
  'http_req_duration{kind:auth}':  [`p(95)<${SLO.auth.p95}`,  `p(99)<${SLO.auth.p99}`],
};

// разбивка задержек по эндпоинтам: k6 считает подметрики только для метрик с порогом,
// поэтому здесь порог-«наблюдатель», который всегда выполняется
for (const name of ['GET /properties', 'GET /properties/{id}', 'GET /bookings',
  'POST /bookings', 'POST /favorites/{id}', 'POST /auth/login']) {
  thresholds[`http_req_duration{name:${name}}`] = ['max>=0'];
}

// Модель «открытая» (arrival rate): RPS задаётся независимо от того, как быстро отвечает
// сервис, — так деградация видна как рост задержек и ошибок, а не как падение RPS.
const profiles = {
  // проверка работоспособности сценария: 2 пользователя, 30 секунд
  smoke: {
    scenarios: {
      smoke: { executor: 'constant-vus', vus: 2, duration: '30s' },
    },
  },
  // ожидаемая пиковая нагрузка: разгон до 50 RPS, 3 минуты на плато
  load: {
    scenarios: {
      load: {
        executor: 'ramping-arrival-rate',
        startRate: 5, timeUnit: '1s', preAllocatedVUs: 30, maxVUs: 200,
        stages: [
          { target: 50, duration: '1m' },
          { target: 50, duration: '3m' },
          { target: 0, duration: '30s' },
        ],
      },
    },
  },
  // поиск предела: ступени по 50 RPS до 300 RPS
  stress: {
    scenarios: {
      stress: {
        executor: 'ramping-arrival-rate',
        startRate: 50, timeUnit: '1s', preAllocatedVUs: 100, maxVUs: 600,
        stages: [
          { target: 100, duration: '1m' },
          { target: 150, duration: '1m' },
          { target: 200, duration: '1m' },
          { target: 250, duration: '1m' },
          { target: 300, duration: '1m' },
          { target: 0, duration: '30s' },
        ],
      },
    },
  },
  // резкий всплеск (рассылка/реклама): 10 → 300 RPS за 10 секунд и восстановление
  spike: {
    scenarios: {
      spike: {
        executor: 'ramping-arrival-rate',
        startRate: 10, timeUnit: '1s', preAllocatedVUs: 100, maxVUs: 600,
        stages: [
          { target: 10, duration: '30s' },
          { target: 300, duration: '10s' },
          { target: 300, duration: '1m' },
          { target: 10, duration: '10s' },
          { target: 10, duration: '1m' },
        ],
      },
    },
  },
};

if (!profiles[PROFILE]) {
  throw new Error(`неизвестный профиль ${PROFILE}: ${Object.keys(profiles).join(', ')}`);
}

export const options = {
  ...profiles[PROFILE],
  thresholds,
  setupTimeout: '3m',
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  insecureSkipTLSVerify: true, // локальный стенд с сертификатом собственного CA
};
