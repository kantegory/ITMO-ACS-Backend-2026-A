import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate } from 'k6/metrics';

const base = (__ENV.BASE_URL || '').replace(/\/+$/, '');
const profile = __ENV.PROFILE || 'smoke';
const multiplier = Number(__ENV.RATE_MULTIPLIER || 1);
const loadSeconds = Number(__ENV.LOAD_DURATION_SECONDS || 30);
const workloadRequests = new Counter('workload_requests');
const operationFailed = new Rate('operation_failed');

if (!/^https?:\/\/[^/]+(?:\/[^?#]*)?$/.test(base)) {
  throw new Error('BASE_URL must point to a dedicated test API and include /v1');
}
if (!['smoke', 'load', 'stress'].includes(profile)) {
  throw new Error('PROFILE must be smoke, load or stress');
}
if (!Number.isInteger(multiplier) || multiplier < 1) {
  throw new Error('RATE_MULTIPLIER must be a positive integer');
}
if (!Number.isInteger(loadSeconds) || loadSeconds < 1) {
  throw new Error('LOAD_DURATION_SECONDS must be a positive integer');
}

const workload = {
  read: { rate: 10, p95: 250, p99: 500, vus: 6 },
  write: { rate: 1, p95: 350, p99: 700, vus: 4 },
  auth: { rate: 1, p95: 500, p99: 900, vus: 4 },
};

function scenario(name, spec) {
  const common = { exec: name, gracefulStop: '5s' };
  const rate = spec.rate * multiplier;
  if (profile === 'smoke') {
    return { ...common, executor: 'per-vu-iterations', vus: 1, iterations: 3, maxDuration: '20s' };
  }
  if (profile === 'load') {
    return {
      ...common, executor: 'constant-arrival-rate', rate, duration: `${loadSeconds}s`,
      timeUnit: '1s', preAllocatedVUs: spec.vus * multiplier,
    };
  }
  return {
    ...common, executor: 'ramping-arrival-rate', startRate: rate, timeUnit: '1s',
    preAllocatedVUs: spec.vus * multiplier,
    stages: [
      { duration: '10s', target: rate },
      { duration: '15s', target: 2 * rate },
      { duration: '15s', target: 3 * rate },
      { duration: '10s', target: rate },
    ],
  };
}

const scenarios = {};
const thresholds = { dropped_iterations: ['count==0'] };
for (const [name, spec] of Object.entries(workload)) {
  scenarios[name] = scenario(name, spec);
  thresholds[`http_req_duration{operation:${name}}`] = [
    `p(95)<${spec.p95}`, `p(99)<${spec.p99}`,
  ];
  thresholds[`operation_failed{operation:${name}}`] = [
    profile === 'smoke' ? 'rate==0' : 'rate<0.01',
  ];
}

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
};

function request(method, path, status, operation, label, body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return http.request(method, base + path, body === undefined ? null : JSON.stringify(body), {
    headers,
    timeout: '5s',
    redirects: 0,
    responseCallback: http.expectedStatuses(status),
    tags: { name: label, operation },
  });
}

function parse(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}

function seed(method, path, status, body, token) {
  const response = request(method, path, status, 'setup', `${method} ${path}`, body, token);
  const parsed = parse(response);
  if (response.status !== status || parsed === null) {
    throw new Error(`Setup failed: ${method} ${path}, HTTP ${response.status}`);
  }
  return parsed;
}

export function setup() {
  const run = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const password = `Fixture-${run}-Aa1`;
  const employer = seed('POST', '/auth/register', 201, {
    email: `k6-employer-${run}@example.test`, password, role: 'employer',
  });
  const email = `k6-candidate-${run}@example.test`;
  const candidate = seed('POST', '/auth/register', 201, { email, password, role: 'candidate' });
  if (!employer.access_token || !candidate.access_token) {
    throw new Error('Setup did not receive access tokens');
  }
  seed('PUT', '/profiles/company', 200, { name: `k6 Company ${run}` }, employer.access_token);
  const vacancy = seed('POST', '/vacancies', 201, {
    title: `k6 Go vacancy ${run}`, currency_code: 'RUB', format: 'remote', status: 'active',
  }, employer.access_token);
  if (!vacancy.id) throw new Error('Setup did not receive a vacancy ID');
  return { email, password, token: candidate.access_token, run, vacancyId: vacancy.id };
}

function record(response, status, name, valid) {
  const correctStatus = response.status === status;
  const correctBody = correctStatus && valid(parse(response));
  workloadRequests.add(1, { operation: name });
  operationFailed.add(!correctBody, { operation: name });
  check(response, {
    [`${name}: expected HTTP status`]: () => correctStatus,
    [`${name}: expected response body`]: () => correctBody,
  }, { operation: name });
}

export function read(data) {
  const path = `/vacancies?status=active&format=remote&search_query=${encodeURIComponent(data.run)}`;
  const response = request('GET', path, 200, 'read', 'GET /vacancies');
  record(response, 200, 'read', (json) => (
    Array.isArray(json?.data) && json.data.some((vacancy) => vacancy.id === data.vacancyId)
  ));
}

export function write(data) {
  const response = request('POST', '/resumes', 201, 'write', 'POST /resumes', {
    full_name: 'K6 Test Candidate',
    title: `Go developer ${exec.scenario.iterationInTest}`,
  }, data.token);
  record(response, 201, 'write', (json) => typeof json?.id === 'string');
}

export function auth(data) {
  const response = request('POST', '/auth/login', 200, 'auth', 'POST /auth/login', {
    email: data.email, password: data.password,
  });
  record(response, 200, 'auth', (json) => typeof json?.access_token === 'string' && json.access_token.length > 0);
}

export function handleSummary(data) {
  const duration = data.state.testRunDurationMs / 1000;
  const dropped = data.metrics.dropped_iterations?.values.count ?? 0;
  const rows = Object.keys(workload).map((name) => {
    const timing = data.metrics[`http_req_duration{operation:${name}}`];
    const result = data.metrics[`operation_failed{operation:${name}}`]?.values;
    const count = (result?.passes ?? 0) + (result?.fails ?? 0);
    // A Rate records true as its passes field, so those are failed operations here.
    const errors = result?.passes ?? 0;
    return {
      operation: name,
      requests: count,
      p95_ms: timing?.values['p(95)'] ?? null,
      p99_ms: timing?.values['p(99)'] ?? null,
      errors,
    };
  });
  const requests = data.metrics.workload_requests?.values.count ?? 0;
  // Arrival-rate profiles use a fixed schedule. Setup requests are not counted.
  const window = profile === 'load' ? loadSeconds : profile === 'stress' ? 50 : duration;
  const rps = window > 0 ? requests / window : 0;
  const summary = { profile, requests, rps, window_seconds: window, dropped, operations: rows };
  const fmt = (value) => value === null ? 'n/a' : value.toFixed(2);
  const lines = [
    '', `Job Search API | k6 profile: ${profile}`,
    `Requests: ${requests} | RPS: ${rps.toFixed(2)} | Dropped: ${dropped}`,
    'Operation      Requests     p95, ms     p99, ms      Errors',
    ...rows.map((row) => [
      row.operation.padEnd(12), String(row.requests).padStart(10),
      fmt(row.p95_ms).padStart(11), fmt(row.p99_ms).padStart(11),
      String(row.errors).padStart(11),
    ].join('')),
    '',
  ];
  const output = { stdout: lines.join('\n') + '\n' };
  if (__ENV.SUMMARY_PATH) output[__ENV.SUMMARY_PATH] = JSON.stringify(summary, null, 2) + '\n';
  return output;
}
