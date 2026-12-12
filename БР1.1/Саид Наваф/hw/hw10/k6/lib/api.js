import http from 'k6/http';
import { check } from 'k6';
import { BASE_URL, ENDPOINTS, PASSWORD } from './config.js';

http.setResponseCallback(http.expectedStatuses({ min: 200, max: 399 }));

const JSON_HEADERS = { 'Content-Type': 'application/json' };

let phase = 'run';

export function setPhase(name) {
  phase = name;
}

export function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function params(id, token, keepBody) {
  const meta = ENDPOINTS[id];
  const headers = Object.assign({}, JSON_HEADERS);
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const p = {
    headers,
    tags: { endpoint: id, name: id, service: meta.service, kind: meta.kind, phase },
  };
  if (!keepBody) {
    p.responseType = 'none';
  }
  return p;
}

function verify(res, id, expected) {
  check(res, { 'status is expected': (r) => r.status === expected }, { endpoint: id });
  return res;
}

export function get(id, path, token, expected = 200, keepBody = false) {
  return verify(http.get(`${BASE_URL}${path}`, params(id, token, keepBody)), id, expected);
}

export function post(id, path, payload, token, expected = 201, keepBody = false) {
  return verify(http.post(`${BASE_URL}${path}`, JSON.stringify(payload), params(id, token, keepBody)), id, expected);
}

export function vacancyPayload(categoryId) {
  const n = randomInt(1, 1000000);
  return {
    title: `Backend developer ${n}`,
    description: 'Development and support of high-load backend services',
    requirements: 'Go, PostgreSQL, Docker',
    working_conditions: 'Remote, flexible schedule',
    salary_min: randomInt(80, 150) * 1000,
    salary_max: randomInt(160, 300) * 1000,
    experience_required: randomInt(0, 5),
    city: pick(['Moscow', 'Saint Petersburg', 'Kazan', 'Novosibirsk']),
    category_id: categoryId,
  };
}

export function resumePayload() {
  return {
    desired_position: `Software engineer ${randomInt(1, 1000000)}`,
    expected_salary: randomInt(80, 300) * 1000,
    experience: randomInt(0, 10),
    about: 'Backend development, APIs, databases',
  };
}

export function registerUser(email, role, expected = 201, keepBody = false) {
  return post('register', '/api/v1/auth/register', { email, password: PASSWORD, phone: '+79990000000', role }, null, expected, keepBody);
}

export function loginUser(email, keepBody = false) {
  return post('login', '/api/v1/auth/login', { email, password: PASSWORD }, null, 200, keepBody);
}

export function listVacancies(token) {
  return get('vacancies_list', `/api/v1/vacancies?limit=20&offset=${randomInt(0, 40)}`, token);
}
