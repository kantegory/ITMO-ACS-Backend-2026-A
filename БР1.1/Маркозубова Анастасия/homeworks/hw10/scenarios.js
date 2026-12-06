import http from 'k6/http';
import { check } from 'k6';
import { scenario } from 'k6/execution';

const base = __ENV.BASE_URL || 'http://127.0.0.1:18087';
if (!/^http:\/\/127\.0\.0\.1:18087$/.test(base)) throw new Error('Use the SSH tunnel to the isolated LAB7 namespace');
const profiles = {
  smoke: { executor: 'constant-arrival-rate', rate: 3, duration: '20s' },
  load: { executor: 'constant-arrival-rate', rate: 12, duration: '2m' },
  spike: { executor: 'ramping-arrival-rate', startRate: 6, stages: [
    {target: 6, duration:'30s'}, {target: 24, duration:'10s'},
    {target: 24, duration:'30s'}, {target: 6, duration:'20s'}] },
};
const profile = __ENV.PROFILE || 'smoke';
if (!profiles[profile]) throw new Error('Choose smoke, load or spike');
export const options = {
  scenarios: {api: {timeUnit:'1s', preAllocatedVUs:8, maxVUs:16, ...profiles[profile]}},
  summaryTrendStats: ['avg','p(95)','p(99)','max'],
  thresholds: {
    http_req_failed:['rate<0.01'], checks:['rate>0.99'], dropped_iterations:['count==0'],
    'http_req_duration{flow:read}':['p(95)<300','p(99)<700'],
    'http_req_duration{flow:login}':['p(95)<600','p(99)<1200'],
    'http_req_duration{flow:write}':['p(95)<800','p(99)<1500'],
  }
};
const reads=['/vacancy/api/vacancies/','/resume/api/resumes/','/profile/api/companies/','/reference/api/industries/'];
const auth='/auth/api/auth/';
const password='Lab7-test-only-45';
const post=(path,payload,flow,status)=>http.post(base+auth+path,JSON.stringify(payload),{
  headers:{'Content-Type':'application/json'},tags:{flow},responseCallback:http.expectedStatuses(status),timeout:'5s'
});
export function setup(){
  const stamp=String(Date.now());
  const email='k6-'+stamp+'@example.com';
  const r=post('register',{email,password,role:'seeker'},'setup',200);
  if(r.status!==200) throw new Error('Registration HTTP '+r.status);
  return {stamp,email};
}
export default function(data){
  const i=scenario.iterationInTest, pick=i%20;
  if(pick===0){
    const r=post('register',{email:'k6-'+data.stamp+'-'+i+'@example.com',password,role:'seeker'},'write',200);
    check(r,{'register 200':x=>x.status===200});
  }else if(pick<=3){
    const r=post('login',{email:data.email,password},'login',200);
    check(r,{'login 200 and JWT':x=>x.status===200 && Boolean(x.json('accessToken'))});
  }else{
    const path=reads[pick%reads.length];
    const r=http.get(base+path,{tags:{flow:'read'},responseCallback:http.expectedStatuses(200),timeout:'5s'});
    check(r,{'read 200 and JSON':x=>x.status===200 && (x.headers['Content-Type']||'').includes('application/json')});
  }
}
