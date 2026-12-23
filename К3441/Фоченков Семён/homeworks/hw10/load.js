import http from 'k6/http';
import {check, sleep} from 'k6';
const base = 'http://127.0.0.1:18429';
const profile = __ENV.PROFILE || 'smoke';
const profiles = {
  smoke: {vus:1, iterations:5},
  load: {stages:[{duration:'15s',target:8},{duration:'60s',target:8},{duration:'15s',target:0}]},
  stress: {stages:[{duration:'20s',target:8},{duration:'30s',target:20},{duration:'20s',target:0}]}
};
if (!profiles[profile] || !__ENV.DEMO_TOKEN) throw Error('Check PROFILE and DEMO_TOKEN');
const thresholds = {checks:['rate>0.99'],http_req_failed:['rate<0.01'],http_reqs:['rate>10']};
for (const [op,target] of [['auth',2],['write',4],['read',6]]) {
  thresholds['http_req_duration{op:'+op+'}']=['p(95)<200','p(99)<250'];
  thresholds['http_reqs{op:'+op+'}']=['rate>='+target];
}
export const options = {...profiles[profile], thresholds,summaryTrendStats:['avg','p(95)','p(99)','max']};
const headers = {'Content-Type':'application/json',Authorization:'Bearer '+__ENV.DEMO_TOKEN};
const path='/pipeline/get_all_pipelines?page=1&size=10';
const config={custom_pipeline:{stages:[{jobs:[{job_desc:'score',script:'echo demo'}]}]}};
export default function() {
  const denied = http.get(base+path,{tags:{op:'auth'},responseCallback:http.expectedStatuses(401)});
  check(denied,{'denied':r=>r.status===401});
  const write={headers,tags:{op:'write'}};
  const read={headers,tags:{op:'read'}};
  const result=http.post(base+'/jobs/run-custom-jobs',JSON.stringify(config),write);
  if(!check(result,{'created':r=>r.status===200 && r.json('pipeline_id')>0})) return;
  const id=result.json('pipeline_id');
  check(http.get(base+path,read),{'page':r=>r.status===200 && r.json('items').length>0});
  const url=base+'/pipeline/get_pipeline/'+id;
  check(http.get(url,read),{'running':r=>r.status===200 && r.json('status')==='running'});
  check(http.del(base+'/pipeline/stop_pipeline?pipeline_id='+id,null,write),{'cancel':r=>r.status===200});
  check(http.get(url,read),{'stopped':r=>r.status===200 && r.json('status')==='stopped'});
  sleep(0.2);
}
