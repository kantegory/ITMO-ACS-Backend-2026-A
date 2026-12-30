import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 1,
  iterations: 1,
  maxRedirects: 0,
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate==0'] },
};

export default function () {
  const response = http.get('http://127.0.0.1:18919/api/v1/carpets?limit=1', {
    headers: { 'X-HW9-Demo': 'swagger' },
    timeout: '5s',
  });
  check(response, {
    'catalog HTTP 200': r => r.status === 200,
    'catalog items array': r => r.status === 200 && Array.isArray(r.json('items')),
    'catalog total present': r => r.status === 200 && Number.isInteger(r.json('total')),
  });
}
