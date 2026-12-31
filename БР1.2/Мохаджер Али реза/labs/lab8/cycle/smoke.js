import http from 'k6/http';
import {check,fail,sleep} from 'k6';
import {Counter,Rate,Trend} from 'k6/metrics';
import crypto from 'k6/crypto';
const mode=__ENV.MODE, base='http://'+__ENV.LAB_IP+'/api/v1';
if(!/^10\.43\.\d+\.\d+$/.test(__ENV.LAB_IP)||!['smoke','baseline'].includes(mode)) throw Error('private lab only');
const n=mode==='smoke'?120:40;
const hits=new Counter('lab8_hits'), errors=new Rate('lab8_errors'), latency=new Trend('lab8_latency',true);
export const options={
 scenarios:{shop:{executor:'constant-arrival-rate',rate:1,timeUnit:'1s',duration:'119500ms',preAllocatedVUs:4,maxVUs:5,gracefulStop:'5s'}},
 maxRedirects:0,systemTags:['method','status','scenario','name'],summaryTrendStats:['avg','med','p(95)','p(99)','max'],
 thresholds:{checks:['rate==1'],dropped_iterations:['count==0'],lab8_hits:['count=='+(10*n)],lab8_errors:['rate<0.005'],lab8_latency:['p(95)<500','p(99)<1000']}
};
const params=(token,name)=>({timeout:'2s',tags:{name},headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}});
export function setup(){
 const c=http.get(base+'/carpets',params(null,'fixture')).json();
 if(c.total!==20||c.items.length!==20||!c.items.every(x=>x.title.startsWith('Lab8-')))fail('fixture mismatch');
 const id=crypto.sha256(String(crypto.randomBytes(16))+Date.now(),'hex');
 const r=http.post(base+'/auth/register',JSON.stringify({first_name:'Lab',last_name:'Tester',email:'lab'+id.slice(0,12)+'@example.com',password:id+'Aa!9'}),params(null,'setup'));
 if(r.status!==200||!r.json('token'))fail('registration '+r.status);
 return {token:r.json('token'),ids:c.items.map(x=>x.id)};
}
export default function(d){
 const id=d.ids[__ITER%d.ids.length], item='/carpets/'+id;
 for(const [path,svc] of [['/categories','catalog'],['/carpets','catalog'],[item,'catalog'],[item+'/images','catalog'],[item+'/reviews','review'],['/users/me','identity'],['/cart','cart'],['/users/me/orders','order'],['/carpets?limit=5','catalog'],[item+'/reviews','review']]){
  const name=path.replace(/\/\d+/,'/:id');
  const r=http.get(base+path,params(['catalog','review'].includes(svc)?null:d.token,name));
  const ok=check(r,{[name]:x=>x.status===200&&x.body.length>0});
  if(!ok)console.warn(name,r.status);hits.add(1);errors.add(!ok);latency.add(r.timings.duration); sleep(0.15);
 }
}
export function teardown(d){
 const r=http.del(base+'/users/me',null,params(d.token,'cleanup'));
 check(r,{'cleanup':x=>x.status===204});
}
