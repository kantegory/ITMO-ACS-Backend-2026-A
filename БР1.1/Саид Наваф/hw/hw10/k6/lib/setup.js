import { PASSWORD, SEED_VACANCIES } from './config.js';
import { get, post, registerUser, vacancyPayload, resumePayload, pick, setPhase } from './api.js';

function must(res, what) {
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`setup failed at ${what}: HTTP ${res.status} ${res.body}`);
  }
  return res.json();
}

export function prepare() {
  setPhase('setup');
  const stamp = Date.now();
  const employerEmail = `lt_employer_${stamp}@loadtest.local`;
  const applicantEmail = `lt_applicant_${stamp}@loadtest.local`;

  const employer = must(registerUser(employerEmail, 'employer', 201, true), 'register employer');
  const applicant = must(registerUser(applicantEmail, 'applicant', 201, true), 'register applicant');

  const categories = must(get('categories', '/api/v1/categories', null, 200, true), 'categories');
  const categoryIds = categories.map((c) => c.id);

  const vacancyIds = [];
  for (let i = 0; i < SEED_VACANCIES; i++) {
    const v = must(post('vacancy_create', '/api/v1/vacancies', vacancyPayload(pick(categoryIds)), employer.token, 201, true), 'seed vacancy');
    vacancyIds.push(v.id);
  }

  const resume = must(post('resume_create', '/api/v1/resumes', resumePayload(), applicant.token, 201, true), 'seed resume');

  return {
    password: PASSWORD,
    employerEmail,
    applicantEmail,
    employerToken: employer.token,
    applicantToken: applicant.token,
    categoryIds,
    vacancyIds,
    resumeId: resume.id,
  };
}
