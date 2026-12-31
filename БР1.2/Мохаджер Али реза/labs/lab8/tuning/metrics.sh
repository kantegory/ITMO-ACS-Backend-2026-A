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

import pathlib
def sample(expr,ts):
 return json.load(urlopen(host+'9090/api/v1/query?'+url.urlencode({'query':expr,'time':ts}),timeout=6))['data']['result']
def values(expr,t):
 return {r['metric']['pod']:round(float(r['value'][1]),3) for r in sample(expr,t)}
def compare(t):
 def m(key):return 'lab8_pod_'+key+'{namespace="carpetshop-lab8"}[110s]'
 cpu=values('1000*rate('+m('cpu_usage_seconds_total')+')',t)
 ram=values('max_over_time('+m('memory_working_set_bytes')+')/1048576',t)
 throttle=values('100*rate('+m('cpu_cfs_throttled_periods_total')+')/clamp_min(rate('+m('cpu_cfs_periods_total')+'),0.000001)',t)
 return {p:[cpu[p],ram[p],throttle[p]] for p in cpu}
start=int(pathlib.Path('baseline.start').read_text())
end=int(pathlib.Path('baseline.ok').read_text())
print(json.dumps(dict(before=compare(1798669492),after=compare(end-2),start=start,end=end)))

PY
