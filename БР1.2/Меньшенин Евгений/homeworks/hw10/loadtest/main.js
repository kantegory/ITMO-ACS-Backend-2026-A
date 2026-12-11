import http from 'k6/http';
import { check, fail } from 'k6';
import exec from 'k6/execution';
import { Rate } from 'k6/metrics';
import { profile } from './profiles.js';

const base = (__ENV.BASE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');
const mode = __ENV.WORKLOAD || 'catalog';
if (!['catalog', 'booking', 'login'].includes(mode)) throw new Error(`Unknown WORKLOAD: ${mode}`);
const errors = new Rate('business_errors');
export const options = {
  scenarios: { main: profile(__ENV.PROFILE || 'smoke') },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(95)', 'p(99)'],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    business_errors: ['rate<0.01'],
    checks: ['rate>0.99'],
    'http_req_duration{phase:load}': ['p(95)<500', 'p(99)<1000'],
    dropped_iterations: ['count==0'],
  },
};
function params(name, token, phase = 'load') {
  return {headers: {'Content-Type': 'application/json', ...(token ? {Authorization: `Bearer ${token}`} : {})}, tags: {name, phase}, timeout: '15s'};
}
function must(response, status, label) {
  if (response.status !== status) fail(`${label}: expected ${status}, got ${response.status}`);
  return response.json();
}
export function setup() {
  const run = `${Date.now()}-${Math.floor(Math.random()*1e8)}`;
  const email = `k6-${run}@example.test`;
  const password = `Test-${run}!`;
  const account = must(http.post(`${base}/api/users/register`, JSON.stringify({email,password,firstName:'Load',lastName:'Test',role:'owner'}),params('register',null,'setup')),201,'register');
  const auth = must(http.post(`${base}/api/auth/login`, JSON.stringify({email,password}),params('login',null,'setup')),200,'login');
  const token = auth.accessToken;
  if (!token) fail('Login response did not contain accessToken');
  const restaurant = must(http.post(`${base}/api/restaurants`,JSON.stringify({name:`k6-${run}`,address:'Test fixture',cuisineType:'Test',openingTime:'00:00',closingTime:'23:59'}),params('restaurant-create',token,'setup')),201,'restaurant');
  const table = must(http.post(`${base}/api/tables`,JSON.stringify({restaurantId:restaurant.id,tableNumber:1,capacity:4}),params('table-create',token,'setup')),201,'table');
  return {email,password,token,userId:account.id,restaurantId:restaurant.id,tableId:table.id};
}
export default function(data) {
  let responses;
  if (mode === 'login') {
    responses = [http.post(`${base}/api/auth/login`,JSON.stringify({email:data.email,password:data.password}),params('login',null))];
  } else if (mode === 'booking') {
    // Unique date per iteration avoids measuring deliberate slot conflicts as server errors.
    const date = new Date(Date.UTC(2030,0,1) + exec.scenario.iterationInTest * 86400000).toISOString().slice(0,10);
    const created = http.post(`${base}/api/bookings`,JSON.stringify({tableId:data.tableId,bookingDate:date,startTime:'12:00',endTime:'13:00',guests:2}),params('booking-create',data.token));
    const ok = check(created, {'booking created': r => r.status === 201});
    errors.add(!ok);
    if (!ok) return;
    const id = created.json('id');
    const got = http.get(`${base}/api/bookings/${id}`,params('booking-read',data.token));
    const removed = http.del(`${base}/api/bookings/${id}`,null,params('booking-cancel',data.token));
    const valid = check(got, {'booking readable':r=>r.status===200}) && check(removed, {'booking cancelled':r=>r.status===204});
    errors.add(!valid);
    return;
  } else {
    responses = http.batch([
      ['GET',`${base}/api/restaurants?page=1&limit=10`,null,params('restaurants')],
      ['GET',`${base}/api/restaurants/${data.restaurantId}`,null,params('restaurant-detail')],
      ['GET',`${base}/api/tables?restaurantId=${data.restaurantId}&guests=2`,null,params('tables')],
      ['GET',`${base}/api/reviews/restaurant/${data.restaurantId}`,null,params('reviews')],
      ['GET',`${base}/api/users/me`,null,params('profile',data.token)],
    ]);
  }
  for (const response of responses) {
    const valid = check(response, {'HTTP 200': r => r.status === 200});
    errors.add(!valid);
  }
}
export function teardown(data) {
  if (!data) return;
  const p = params('fixture-cleanup',data.token,'cleanup');
  http.del(`${base}/api/tables/${data.tableId}`,null,p);
  http.del(`${base}/api/restaurants/${data.restaurantId}`,null,p);
  http.del(`${base}/api/users/${data.userId}`,null,p);
}
export function handleSummary(data) {
  const summary = {...data};
  // k6 includes setup() return values, including the fixture password and JWT.
  delete summary.setup_data;
  return { [__ENV.SUMMARY_PATH || 'summary.json']: JSON.stringify(summary,null,2), stdout: JSON.stringify({metrics:data.metrics},null,2)+'\n' };
}
