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
from datetime import datetime,timezone
def iso(sec):return datetime.fromtimestamp(sec,timezone.utc).isoformat()
def read(name):return int(Path(name).read_text())
d=g('dashboards/uid/lab8-before-hpa')['dashboard']
d=json.loads(json.dumps(d).replace('fixed','warm'))
uid='lab8-tuned'
d.update(uid=uid,title='CarpetShop / LR8 / Tuned before HPA',id=None,version=0,time={'from':iso(read('smoke.start')-5),'to':iso(read('baseline.ok')+5)})
if not any(i['uid']==uid for i in g('search?tag=lab8')):
 print(g('dashboards/db',{'dashboard':d,'overwrite':False})['status'])
obj=g('dashboards/uid/'+uid)
print(obj['meta']['url'])
for mode in ['smoke','baseline']:
 start=read(mode+'.start')
 end=read(mode+'.ok')
 if not g('annotations?dashboardUID='+uid+'&from='+str(start*1000)+'&to='+str(end*1000-1)+'&tags='+mode):
  print(g('annotations',dict(dashboardUID=uid,time=start*1000,timeEnd=end*1000-1,tags=['lab8',mode],text='k6 '+mode+' / tuned')))
 print(mode,[(r['metric'].get('__name__'),r['value'][1]) for r in g('datasources/proxy/uid/prometheus/api/v1/query?'+url.urlencode(dict(query='{__name__=~"k6_lab8.*",trial="warm",profile="'+mode+'"}',time=end)))['data']['result']])

PY
