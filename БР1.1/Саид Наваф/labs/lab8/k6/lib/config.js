export const BASE_URL = (__ENV.BASE_URL || 'http://jobsearch.localtest.me:8081').replace(/\/$/, '');
export const PROFILE = __ENV.PROFILE || 'smoke';
export const RUN_ID = __ENV.RUN_ID || `${PROFILE}`;
export const TESTID = __ENV.TESTID || RUN_ID;
export const TARGET_RPS = Number(__ENV.TARGET_RPS || 50);
export const JOURNEY_VUS = Number(__ENV.JOURNEY_VUS || 30);
export const MAX_VUS = Number(__ENV.MAX_VUS || 300);
export const SOAK_MINUTES = Number(__ENV.SOAK_MINUTES || 30);
export const SEED_VACANCIES = Number(__ENV.SEED_VACANCIES || 30);
export const PASSWORD = __ENV.TEST_PASSWORD || 'LoadTest#2026';

export const SLO = {
  read: { p95: Number(__ENV.SLO_READ_P95 || 200), p99: Number(__ENV.SLO_READ_P99 || 500) },
  write: { p95: Number(__ENV.SLO_WRITE_P95 || 400), p99: Number(__ENV.SLO_WRITE_P99 || 1000) },
  auth: { p95: Number(__ENV.SLO_AUTH_P95 || 600), p99: Number(__ENV.SLO_AUTH_P99 || 1200) },
  errorRate: Number(__ENV.SLO_ERROR_RATE || 0.01),
};

export const ENDPOINTS = {
  categories: { service: 'job', kind: 'read', label: 'GET /api/v1/categories' },
  vacancies_list: { service: 'job', kind: 'read', label: 'GET /api/v1/vacancies' },
  vacancy_get: { service: 'job', kind: 'read', label: 'GET /api/v1/vacancies/{id}' },
  vacancy_create: { service: 'job', kind: 'write', label: 'POST /api/v1/vacancies' },
  resumes_list: { service: 'candidate', kind: 'read', label: 'GET /api/v1/resumes' },
  resume_get: { service: 'candidate', kind: 'read', label: 'GET /api/v1/resumes/{id}' },
  resume_create: { service: 'candidate', kind: 'write', label: 'POST /api/v1/resumes' },
  profile: { service: 'candidate', kind: 'read', label: 'GET /api/v1/profile' },
  apply: { service: 'interaction', kind: 'write', label: 'POST /api/v1/applications' },
  login: { service: 'auth', kind: 'auth', label: 'POST /api/v1/auth/login' },
  register: { service: 'auth', kind: 'auth', label: 'POST /api/v1/auth/register' },
};
