import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';

const base = (__ENV.BASE_URL || 'http://localhost:8088/backend').replace(/\/$/, '');
const profile = __ENV.PROFILE || 'smoke';
const recipeId = __ENV.RECIPE_ID || '1';
const errors = new Rate('functional_errors');
const profiles = {
  benchmark: { executor: 'ramping-vus', startVUs: 1, stages: [
    { duration: '30s', target: 10 },
    { duration: '60s', target: 10 },
    { duration: '30s', target: 25 },
    { duration: '120s', target: 25 },
    { duration: '30s', target: 0 },
  ] },
  smoke: { executor: 'constant-vus', vus: 1, duration: '15s' },
  load: { executor: 'constant-vus', vus: 10, duration: '30s' },
  stress: { executor: 'ramping-vus', startVUs: 1, stages: [
    { duration: '15s', target: 10 }, { duration: '15s', target: 25 },
    { duration: '15s', target: 50 }, { duration: '30s', target: 50 },
    { duration: '15s', target: 0 },
  ] },
};
if (!profiles[profile]) throw new Error('Unknown PROFILE: ' + profile);
export const options = {
  scenarios: { [profile]: { ...profiles[profile], gracefulStop: '5s' } },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    functional_errors: ['rate<0.01'],
    http_req_duration: ['p(95)<=500', 'p(99)<=1000'],
    ...(profile === 'load' ? { http_reqs: ['rate>=10'] } : {}),
  },
};
function json(res) { try { return res.json(); } catch (_) { return null; } }
function verify(res, name, predicate) {
  const ok = check(res, { [`${name}: status 200`]: r => r.status === 200,
    [`${name}: valid response`]: r => predicate(json(r)) });
  errors.add(!ok, { endpoint: name });
  return ok;
}
function get(path, name, token) {
  return http.get(base + path, { tags: { name }, headers: token ? { Authorization: `Bearer ${token}` } : {} });
}
export function setup() {
  if (!__ENV.EMAIL || !__ENV.PASSWORD) throw new Error('Set EMAIL and PASSWORD');
  const r = get('/health', 'health');
  if (r.status !== 200) throw new Error('Gateway unavailable: ' + r.status);
}
export default function () {
  verify(get('/health', 'health'), 'health', d => d?.status === 'ok');
  const login = http.post(base + '/api/auth/login', JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } });
  const valid = verify(login, 'login', d => typeof d?.token === 'string' && d.token.length > 0);
  if (valid) verify(get('/api/auth/me', 'profile', json(login).token), 'profile', d => d?.id != null);
  verify(get('/api/recipes', 'recipes'), 'recipes', d => Array.isArray(d));
  verify(get(`/api/recipes/${recipeId}`, 'recipe'), 'recipe', d => String(d?.id) === recipeId);
  verify(get(`/api/comments/recipe/${recipeId}`, 'comments'), 'comments', d => Array.isArray(d));
  sleep(1);
}
