import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    catalog: {
      executor: 'constant-arrival-rate',
      rate: 10, timeUnit: '1s', duration: '60s',
      preAllocatedVUs: 5, maxVUs: 10,
    },
  },
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    dropped_iterations: ['count==0'],
  },
};

export default function () {
  const res = http.get('http://api-gateway/api/v1/carpets?test=lab6-k6', {
    timeout: '3s', redirects: 0,
  });
  check(res, {
    'HTTP 200': r => r.status === 200,
    'catalog contains items array': r => {
      try { return Array.isArray(r.json('items')); } catch { return false; }
    },
  });
}
