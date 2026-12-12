import { openModel } from './lib/profiles.js';
import { TESTID } from './lib/config.js';
import { buildThresholds } from './lib/thresholds.js';
import { prepare } from './lib/setup.js';
import { makeSummary } from './lib/summary.js';
import { get, post, randomInt, pick, listVacancies, registerUser, loginUser, vacancyPayload, resumePayload } from './lib/api.js';
import exec from 'k6/execution';

export const options = {
  scenarios: { mix: openModel('mixFlow') },
  thresholds: buildThresholds(),
  tags: { testid: TESTID },
  systemTags: ['proto', 'subproto', 'status', 'method', 'name', 'group', 'check', 'error', 'error_code', 'tls_version', 'scenario', 'expected_response'],
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export function setup() {
  return prepare();
}

const FLOWS = [
  [30, (d) => listVacancies()],
  [20, (d) => get('vacancy_get', `/api/v1/vacancies/${pick(d.vacancyIds)}`)],
  [12, (d) => get('categories', '/api/v1/categories')],
  [7, (d) => get('resumes_list', `/api/v1/resumes?limit=20&offset=${randomInt(0, 20)}`)],
  [5, (d) => get('resume_get', `/api/v1/resumes/${d.resumeId}`)],
  [5, (d) => get('profile', '/api/v1/profile', d.applicantToken)],
  [5, (d) => loginUser(d.applicantEmail)],
  [8, (d) => post('apply', '/api/v1/applications', { vacancy_id: pick(d.vacancyIds), resume_id: d.resumeId }, d.applicantToken)],
  [3, (d) => post('vacancy_create', '/api/v1/vacancies', vacancyPayload(pick(d.categoryIds)), d.employerToken)],
  [3, (d) => post('resume_create', '/api/v1/resumes', resumePayload(), d.applicantToken)],
  [2, (d) => registerUser(`lt_${exec.vu.idInTest}_${exec.scenario.iterationInTest}_${Date.now()}@loadtest.local`, 'applicant')],
];

const TOTAL = FLOWS.reduce((sum, f) => sum + f[0], 0);

export function mixFlow(data) {
  let r = Math.random() * TOTAL;
  for (const [weight, flow] of FLOWS) {
    r -= weight;
    if (r <= 0) {
      flow(data);
      return;
    }
  }
}

export function handleSummary(data) {
  return makeSummary(data, 'mix');
}
