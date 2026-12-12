// Всплеск: резкий рост нагрузки в десять раз и такой же резкий спад.
// Проверяем, что система не падает совсем и восстанавливается сама.
import { seedCatalog, searchProperties } from './lib/api.js';

export const options = {
  scenarios: {
    spike: {
      executor: 'ramping-arrival-rate',
      startRate: 10,
      timeUnit: '1s',
      preAllocatedVUs: 40,
      maxVUs: 300,
      stages: [
        { duration: '30s', target: 10 },   // спокойный фон
        { duration: '10s', target: 150 },  // всплеск
        { duration: '1m', target: 150 },
        { duration: '10s', target: 10 },   // спад
        { duration: '1m', target: 10 },    // восстановление
      ],
    },
  },
  thresholds: {
    'http_req_failed': ['rate<0.1'],
    'op_search_duration': ['p(95)<2000'],
  },
};

export function setup() {
  return seedCatalog(10);
}

export default function (data) {
  searchProperties(data.owner.token, data.cities[__ITER % data.cities.length]);
}
