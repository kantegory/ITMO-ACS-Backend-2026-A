import http from 'k6/http';
import { check, sleep } from 'k6';
import exec from 'k6/execution';
import { Rate } from 'k6/metrics';

const mode = __ENV.MODE || 'read';
const profile = __ENV.PROFILE || 'smoke';
const base = (__ENV.BASE_URL || 'http://127.0.0.1:8081').replace(/\/$/, '');
const vacancy = __ENV.VACANCY_ID || '1';
if (!['read', 'login', 'auth', 'apply'].includes(mode)) throw new Error('Unknown MODE');
if (!['smoke', 'baseline', 'load', 'arrival'].includes(profile)) throw new Error('Unknown PROFILE');
if (!/^\d+$/.test(vacancy)) throw new Error('VACANCY_ID must be numeric');
if (mode === 'apply' && __ENV.ALLOW_WRITES !== 'yes') throw new Error('Apply requires ALLOW_WRITES=yes and fresh fixtures');
if (mode === 'apply' && profile !== 'smoke') throw new Error('Apply is limited to smoke: one request per fixture');
if (mode === 'login' && !['smoke', 'baseline'].includes(profile)) throw new Error('Login capped at 1 VU: use smoke/baseline');
if (profile === 'arrival' && mode !== 'read') throw new Error('Arrival profile is read-only');
const fixtures = mode === 'apply' ? JSON.parse(open(__ENV.FIXTURES || '../fixtures.local.json')) : [];
if (mode === 'apply' && (!Array.isArray(fixtures) || fixtures.length < 1 || fixtures.length > 20)) {
  throw new Error('Provide 1..20 fresh applicant/resume/vacancy fixtures');
}
const pairs = new Set();
for (const row of fixtures) {
  const key = `${row.vacancy_id}:${row.resume_id}`;
  if (!row.email || !row.password || !Number.isInteger(row.vacancy_id) || row.vacancy_id < 1 ||
      !Number.isInteger(row.resume_id) || row.resume_id < 1 || pairs.has(key)) {
    throw new Error('Invalid or repeated fixture pair');
  }
  pairs.add(key);
}
const businessErrors = new Rate('business_errors');
const endpoints = mode === 'read' ? ['vacancies_list', 'vacancy_detail'] :
  mode === 'auth' ? ['profile', 'my_applications'] : [mode];
const p95 = mode === 'login' ? 1500 : mode === 'apply' ? 1000 : mode === 'auth' ? 1000 : 500;
const p99 = mode === 'login' ? 2500 : mode === 'read' ? 1000 : 2000;
const thresholds = {};
for (const name of endpoints) {
  thresholds[`http_req_duration{endpoint:${name}}`] = [`p(95)<${p95}`, `p(99)<${p99}`];
  thresholds[`http_req_failed{endpoint:${name}}`] = [{ threshold: 'rate<0.01', abortOnFail: true, delayAbortEval: '20s' }];
  thresholds[`business_errors{endpoint:${name}}`] = ['rate<0.01'];
}
const profiles = {
  smoke: { executor: 'constant-vus', vus: 1, duration: '1m' },
  baseline: { executor: 'ramping-vus', startVUs: 1, stages: [
    { duration: '1m', target: 5 }, { duration: '3m', target: 5 }, { duration: '1m', target: 0 },
  ] },
  load: { executor: 'ramping-vus', startVUs: 1, stages: [
    { duration: '1m', target: 5 }, { duration: '1m', target: 10 },
    { duration: '2m', target: 10 }, { duration: '1m', target: 0 },
  ] },
  // One iteration = two requests. 1 iteration/s aims at 2 requests/s.
  arrival: { executor: 'constant-arrival-rate', rate: 1, timeUnit: '1s', duration: '3m', preAllocatedVUs: 2, maxVUs: 5 },
};
let scenario = profiles[profile];
if (mode === 'login') scenario = { executor: 'constant-vus', vus: 1, duration: profile === 'smoke' ? '1m' : '5m' };
if (mode === 'apply') scenario = { executor: 'shared-iterations', vus: 1, iterations: fixtures.length, maxDuration: '5m' };
if (profile === 'arrival') thresholds.dropped_iterations = ['count==0'];
export const options = {
  scenarios: { workload: { ...scenario, gracefulStop: '15s' } },
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
  systemTags: ['status', 'method', 'name', 'scenario', 'expected_response'],
};

function params(endpoint, status = 200, token = '') {
  return {
    tags: { endpoint, name: endpoint }, timeout: '10s', redirects: 0,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    responseCallback: http.expectedStatuses(status),
  };
}
function body(response) {
  try { return response.json(); } catch (_) { return null; }
}
function verify(response, endpoint, predicate, status = 200) {
  const data = body(response);
  const ok = response.status === status && !!predicate(data);
  check(response, { [`${endpoint}: status and response`]: () => ok });
  businessErrors.add(!ok, { endpoint });
  return ok;
}
function login(email, password, endpoint) {
  const response = http.post(`${base}/auth/login`, JSON.stringify({ email, password }), params(endpoint));
  const ok = verify(response, endpoint, d => d && d.tokens && typeof d.tokens.access_token === 'string' && d.tokens.access_token.length > 0);
  if (!ok) exec.test.abort('Login failed; check credentials and environment (response not logged)');
  return body(response);
}
export function setup() {
  if (mode === 'read' || mode === 'apply') return {};
  if (!__ENV.TEST_EMAIL || !__ENV.TEST_PASSWORD) throw new Error('Set TEST_EMAIL and TEST_PASSWORD for a dedicated test applicant');
  // Explicitly exclude setup login from endpoint-specific workload thresholds.
  const data = login(__ENV.TEST_EMAIL, __ENV.TEST_PASSWORD, 'setup_login');
  if (mode === 'auth' && data.user.role !== 'applicant') throw new Error('Auth scenario requires applicant');
  return { token: data.tokens.access_token };
}
export default function (data) {
  if (mode === 'read') {
    verify(http.get(`${base}/vacancies?page=1&per_page=10`, params('vacancies_list')), 'vacancies_list',
      d => d && Array.isArray(d.items) && d.pagination);
    verify(http.get(`${base}/vacancies/${vacancy}`, params('vacancy_detail')), 'vacancy_detail',
      d => d && d.id === Number(vacancy));
  } else if (mode === 'login') {
    login(__ENV.TEST_EMAIL, __ENV.TEST_PASSWORD, 'login');
  } else if (mode === 'auth') {
    verify(http.get(`${base}/users/me`, params('profile', 200, data.token)), 'profile', d => d && d.role === 'applicant');
    verify(http.get(`${base}/applications/my?page=1&per_page=10`, params('my_applications', 200, data.token)),
      'my_applications', d => d && Array.isArray(d.items) && d.pagination);
  } else {
    const row = fixtures[exec.scenario.iterationInTest];
    const user = login(row.email, row.password, 'fixture_login');
    if (user.user.role !== 'applicant') exec.test.abort('Fixture user is not an applicant');
    const response = http.post(`${base}/vacancies/${row.vacancy_id}/apply`,
      JSON.stringify({ resume_id: row.resume_id, cover_letter: 'HW10 dedicated test fixture' }),
      params('apply', 201, user.tokens.access_token));
    if (!verify(response, 'apply', d => d && d.id && d.resume && d.resume.id === row.resume_id &&
        d.vacancy && d.vacancy.id === row.vacancy_id, 201)) {
      exec.test.abort('Apply failed; no retry or rollback. Check fixture; a record may already exist.');
    }
  }
  if (profile !== 'arrival') sleep(mode === 'login' ? 2 : 1);
}
