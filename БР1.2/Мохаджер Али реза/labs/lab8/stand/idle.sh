#!/usr/bin/env bash
set -euo pipefail
k(){ sudo -n kubectl --request-timeout=6s "$@"; }
ip=$(k -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip
python3 - <<'PY'
import json,os,base64,subprocess,urllib.parse as url
from urllib.request import Request,urlopen
host='http://'+os.environ['ip']+':'
pw=base64.b64decode(subprocess.check_output(['sudo','-n','kubectl','-n','monitoring','get','secret','grafana','-o','jsonpath={.data.password}']))
def g(path,data=None):
 r=Request(host+'3000/api/'+path,data=json.dumps(data).encode() if data else None,headers={'Authorization':'Basic '+base64.b64encode(b'admin:'+pw).decode(),'Content-Type':'application/json'})
 return json.load(urlopen(r,timeout=6))
def query(expr):
 return g('datasources/proxy/uid/prometheus/api/v1/query?'+url.urlencode({'query':expr}))['data']['result']

from datetime import datetime,timezone
print(datetime.now(timezone.utc).isoformat())
ns='carpetshop-lab8'
def vals(expr):
 return {r['metric']['pod']:float(r['value'][1]) for r in query(expr)}
def metric(key):
 return 'lab8_pod_'+key+'{namespace="'+ns+'"}'
cpu=vals('rate('+metric('cpu_usage_seconds_total')+'[1m])')
ram=vals(metric('memory_working_set_bytes'))
ready=vals(metric('ready'))
restart=vals(metric('restarts_total'))
print("Pod CPU_m Memory_MiB Ready Restarts")
for pod in sorted(ready):
 print(pod,round(cpu[pod]*1000,2),round(ram[pod]/1048576,2),int(ready[pod]),int(restart[pod]))
assert len(ready)==8 and all(ready.values()) and len(cpu)==len(ram)==8
print("HPA",query('lab8_hpa_objects{namespace="'+ns+'"}')[0]['value'][1])
print("Sources",[(r['metric']['source'],r['value'][1]) for r in query('lab8_source_up')])
for p in g('dashboards/uid/lab8-private')['dashboard']['panels']:
 print(p['id'],[len(query(t['expr'])) for t in p['targets']])
PY
