import http from 'k6/http';
import { check } from 'k6';
import { recordRequest } from '../config/thresholds.js';

const model = JSON.parse(open('../traffic.json'));
const publicOps = JSON.parse(open('../../hw9/endpoints.json')).routes.filter(r => r.scope === 'api');
const plan = Object.fromEntries(model.journeys.map(j => [j.name, j.steps]));

export function client(journey, token = '', phase = 'measure') {
  let index = 0;
  function request(step, validate, body = null, params = {}, query = '') {
    if (model.baseUrl !== 'http://127.0.0.1:18929' || !/^hw10-[a-f0-9]{12}$/.test(__ENV.HW10_SANDBOX || ''))
      throw new Error('Use python run_block.py');
    if (phase === 'measure' && plan[journey][index++] !== step)
      throw new Error('Unexpected traffic step: ' + step);
    const [method, path] = step.split(' ');
    const op = publicOps.find(r => r.method === method && r.openapi === model.prefix + path);
    if (!op) throw new Error('Unknown operation ' + step);
    const url = op.openapi.replace(/\{(\w+)\}/g, (_, key) => {
      const id = params[key];
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid ' + key);
      return String(id);
    });
    const headers = { ...model.headers, 'Content-Type': 'application/json' };
    if (request.token) headers.Authorization = 'Bearer ' + request.token;
    const tags = { journey, service: op.service, phase, name: step };
    const r = http.request(method, model.baseUrl + url + query, body && JSON.stringify(body),
      { headers, tags, redirects: 0, timeout: '5s' });
    let data, valid = false;
    try {
      if (r.status === 204) valid = !r.body && validate(null);
      else if (r.status === 200) {
        data = r.json();
        valid = validate(data) === true;
      }
    } catch (_) { valid = false; }
    if (!valid && data && step.includes('reviews')) console.log(JSON.stringify([data.id,data.rating,data.carpet?.id,data.length]));
    check(r, { [step]: () => valid }, tags);
    if (phase === 'measure') recordRequest(journey, r, valid);
    if (!valid) throw new Error(journey + ' ' + step + ' HTTP ' + r.status + ' contract failed');
    return data;
  }
  request.token = token;
  request.finish = () => {
    if (index !== plan[journey].length) throw new Error('Incomplete ' + journey);
  };
  return request;
}
