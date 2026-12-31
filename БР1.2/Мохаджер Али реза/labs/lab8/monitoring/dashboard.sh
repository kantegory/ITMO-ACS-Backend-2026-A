#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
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

dashboard=json.load(open('dashboard.json',encoding='utf-8-sig'))
uid=dashboard['uid']
if not any(item['uid']==uid for item in g('search?tag=lab8')):
 print(g('dashboards/db',{'dashboard':dashboard,'overwrite':False})['status'])
obj=g('dashboards/uid/'+uid)
print(obj['meta']['url'])
for p in obj['dashboard']['panels']:
 print(p['id'],[len(query(t['expr'])) for t in p['targets']])
print('RPS',query(dashboard['panels'][4]['targets'][0]['expr'])[0]['value'][1])
print('HPA',query('lab8_hpa_objects')[0]['value'][1])
print('LR7',g('dashboards/uid/lr7')['dashboard']['title'])

PY
