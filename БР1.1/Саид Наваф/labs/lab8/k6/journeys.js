import { sleep } from 'k6';
import { closedModel } from './lib/profiles.js';
import { TESTID } from './lib/config.js';
import { buildThresholds } from './lib/thresholds.js';
import { prepare } from './lib/setup.js';
import { makeSummary } from './lib/summary.js';
import { get, post, randomInt, pick, listVacancies, loginUser, vacancyPayload } from './lib/api.js';

export const options = {
  scenarios: {
    applicant: closedModel('applicantJourney', 0.7),
    employer: closedModel('employerJourney', 0.3),
  },
  thresholds: buildThresholds(),
  tags: { testid: TESTID },
  systemTags: ['proto', 'subproto', 'status', 'method', 'name', 'group', 'check', 'error', 'error_code', 'tls_version', 'scenario', 'expected_response'],
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export function setup() {
  return prepare();
}

function think(min, max) {
  sleep(randomInt(min * 10, max * 10) / 10);
}

export function applicantJourney(d) {
  get('categories', '/api/v1/categories');
  think(1, 2);
  listVacancies();
  think(1, 3);
  get('vacancy_get', `/api/v1/vacancies/${pick(d.vacancyIds)}`);
  think(2, 4);
  get('vacancy_get', `/api/v1/vacancies/${pick(d.vacancyIds)}`);
  think(1, 3);
  loginUser(d.applicantEmail);
  get('profile', '/api/v1/profile', d.applicantToken);
  think(1, 2);
  post('apply', '/api/v1/applications', { vacancy_id: pick(d.vacancyIds), resume_id: d.resumeId }, d.applicantToken);
  think(2, 5);
}

export function employerJourney(d) {
  loginUser(d.employerEmail);
  get('profile', '/api/v1/profile', d.employerToken);
  think(1, 3);
  const res = post('vacancy_create', '/api/v1/vacancies', vacancyPayload(pick(d.categoryIds)), d.employerToken, 201, true);
  think(1, 2);
  if (res.status === 201) {
    get('vacancy_get', `/api/v1/vacancies/${res.json('id')}`);
  }
  think(1, 3);
  get('resumes_list', `/api/v1/resumes?limit=20&offset=${randomInt(0, 20)}`);
  think(1, 2);
  get('resume_get', `/api/v1/resumes/${d.resumeId}`);
  think(2, 5);
}

export function handleSummary(data) {
  return makeSummary(data, 'journeys');
}
