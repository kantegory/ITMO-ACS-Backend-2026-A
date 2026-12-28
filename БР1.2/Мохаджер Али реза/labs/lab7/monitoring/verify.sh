#!/usr/bin/env bash
set -euo pipefail
k(){ sudo kubectl -n monitoring "$@"; }
k get pods
k rollout status deploy/lr7 --timeout=45s
ip=$(k get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip
curl -fsS --max-time 8 "$ip":3000/api/health
echo
curl -fsS http://127.0.0.1/api/v1/carpets?test=lr7-monitor -o /dev/null -w 'Catalog HTTP %{http_code}\n'
sleep 5
python3 - <<'PY'
from urllib.request import urlopen
import json,os,base64,subprocess
from urllib.request import Request
from urllib.parse import urlencode
host='http://'+os.environ['ip']+':'
pw=base64.b64decode(subprocess.check_output(['sudo','kubectl','-n','monitoring','get','secret','grafana','-o','jsonpath={.data.password}']))
def grafana(path):
 req=Request(host+'3000/api/'+path,headers={'Authorization':'Basic '+base64.b64encode(b'admin:'+pw).decode()})
 return json.load(urlopen(req,timeout=12))
print('Grafana:',grafana('dashboards/uid/lr7')['dashboard']['title'])
for uid in ['prometheus','loki']:
 status=grafana('datasources/uid/'+uid+'/health')['status']
 print(uid,status)
 assert status=='OK'
def read(url):
 return json.load(urlopen(host+url,timeout=10))['data']
a=read('9090/api/v1/query?query=probe_success')['result']
for x in a: print(x['metric'].get('service'),x['value'][1])
b=read('3100/loki/api/v1/label/container/values?since=24h')
print('Loki:',b)
services={x+'-service' for x in 'identity cart catalog order review'.split()}
assert {x['metric']['service'] for x in a if x['value'][1]=='1'}==services
assert services|{'api-gateway','db','rabbitmq'} <= set(b)
q=urlencode({'query':'{namespace="carpetshop",container="api-gateway"} |= "lr7-monitor"', 'since':'2m'})
assert read('3100/loki/api/v1/query_range?'+q)['result']
print('Gateway log verified')
print('MONITORING_OK')
PY
