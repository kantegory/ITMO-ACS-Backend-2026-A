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

from pathlib import Path
def epoch(f): return int(Path(f).read_text())
dashboard=json.load(open('dashboard.json'))
uid=dashboard['uid']
if not any(i['uid']==uid for i in g('search?tag=lab8')):
 print(g('dashboards/db',{'dashboard':dashboard,'overwrite':False})['status'])
obj=g('dashboards/uid/'+uid)
print(obj['meta']['url'])
for mode in ('smoke','baseline'):
 start=epoch(mode+'.start')
 end=epoch(mode+'.ok')
 print(mode,start,end)
 if not g('annotations?dashboardUID='+uid+'&from='+str(start*1000)+'&to='+str(end*1000-1)+'&tags='+mode):
  print(g('annotations',dict(dashboardUID=uid,time=start*1000,timeEnd=end*1000-1,tags=['lab8',mode],text='k6 '+mode+' / pre-HPA')))
for p in obj['dashboard']['panels']:
 for t in p['targets']:
  res=g('datasources/proxy/uid/prometheus/api/v1/query_range?'+url.urlencode(dict(query=t['expr'],start=epoch('smoke.start'),end=epoch('baseline.ok'),step=2)))['data']['result']
  print(p['id'],len(res))
  if p['id'] in (3,4,8):
   print([(x['metric']['pod'].split('-')[0],round(max(float(y[1]) for y in x['values'])/(1048576 if p['id']==4 else 0.001 if p['id']==3 else 1),2)) for x in res])

PY
