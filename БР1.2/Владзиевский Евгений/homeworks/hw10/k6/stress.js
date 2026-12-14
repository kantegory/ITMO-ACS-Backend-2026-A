// Стресс: наращиваем нагрузку, пока система не начнёт деградировать.
// Пороги здесь не блокируют прогон (abortOnFail не ставим) — нам нужна
// точка перелома, а не зелёный результат.
import { sleep } from 'k6';
import { seedCatalog, searchProperties } from './lib/api.js';

export const options = {
  scenarios: {
    ramp: {
      executor: 'ramping-arrival-rate',
      startRate: 20,
      timeUnit: '1s',
      preAllocatedVUs: 50,
      maxVUs: 400,
      stages: [
        { duration: '1m', target: 50 },   // 50 запросов в секунду
        { duration: '1m', target: 100 },
        { duration: '1m', target: 200 },
        { duration: '1m', target: 400 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    // фиксируем, но не прерываем: цель прогона — найти предел
    'http_req_failed': ['rate<0.5'],
  },
};

export function setup() {
  return seedCatalog(10);
}

export default function (data) {
  searchProperties(data.owner.token, data.cities[__ITER % data.cities.length]);
}
