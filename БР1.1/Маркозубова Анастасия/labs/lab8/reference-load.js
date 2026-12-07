import http from 'k6/http';
import { check } from 'k6';

const rate = Number(__ENV.RATE || 60);
if (!Number.isInteger(rate) || rate < 1 || rate > 100) throw new Error('Use RATE between 1 and 100');
export const options = {
  scenarios: { reference: { executor: 'constant-arrival-rate', rate, timeUnit: '1s',
    duration: __ENV.DURATION || '75s', preAllocatedVUs: 18, maxVUs: 32, gracefulStop: '5s' } },
  summaryTrendStats: ['avg', 'p(95)', 'p(99)', 'max'],
  thresholds: {
    http_req_duration: ['p(95)<300','p(99)<700'],
    http_req_failed: [{threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '20s'}],
    checks: ['rate>0.99'], dropped_iterations: ['count==0'],
  },
};
export default function () {
  const res = http.get('http://127.0.0.1:18087/reference/api/industries/', {timeout:'3s'});
  check(res, {'HTTP 200 and JSON': r => r.status === 200 && (r.headers['Content-Type']||'').includes('application/json')});
}
