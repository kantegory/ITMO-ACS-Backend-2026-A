#!/usr/bin/env bash
set -euo pipefail
ip=$(sudo -n kubectl -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip
python3 - <<'PY'
import json,os,base64,subprocess,urllib.parse as url
from urllib.request import Request,urlopen
from pathlib import Path
from datetime import datetime,timezone
host='http://'+os.environ['ip']+':'
pw=base64.b64decode(subprocess.check_output(['sudo','-n','kubectl','-n','monitoring','get','secret','grafana','-o','jsonpath={.data.password}']))
def g(path,data=None):
 r=Request(host+'3000/api/'+path,data=json.dumps(data).encode() if data else None,headers={'Authorization':'Basic '+base64.b64encode(b'admin:'+pw).decode(),'Content-Type':'application/json'})
 return json.load(urlopen(r,timeout=10))
read=lambda f:int(Path(f).read_text())
iso=lambda t:datetime.fromtimestamp(t,timezone.utc).isoformat()
a=read('smoke.start')
b=int(Path('cycle.tsv').read_text().splitlines()[-1].split()[0])
d=g('dashboards/uid/lab8-tuned')['dashboard']
d=json.loads(json.dumps(d).replace('warm','hpa7'))
uid='lab8-cycle7'
d.update(uid=uid,title='CarpetShop / LR8 / HPA 1-2-1',id=None,version=0,time={'from':iso(a-15),'to':iso(b)})
p=g('dashboards/uid/lab8-private')['dashboard']['panels'][13]
for x in d['panels']:x['gridPos']['y']+=8
p.update(id=50,title='Catalog / HPA',gridPos=dict(x=0,y=0,h=8,w=24))
p['fieldConfig']['defaults']['custom']['lineInterpolation']='stepAfter'
d['panels'].insert(0,p)
Path('dashboard.json').write_text(json.dumps(d,ensure_ascii=False,indent=2))
if not any(i['uid']==uid for i in g('search?tag=lab8')):
 print(g('dashboards/db',{'dashboard':d,'overwrite':False})['status'])
print(g('dashboards/uid/'+uid)['meta']['url'])
for mode,f in [('smoke','pulse.end'),('baseline','baseline.end')]:
 start=read(mode+'.start')*1000
 end=read(f)*1000
 if not g('annotations?dashboardUID='+uid+'&from='+str(start)+'&to='+str(end)+'&tags='+mode):
  print(g('annotations',dict(dashboardUID=uid,time=start,timeEnd=end,tags=['lab8',mode],text='k6 '+('scale-up load' if mode=='smoke' else mode))))
def series(expr):
 return g('datasources/proxy/uid/prometheus/api/v1/query_range?'+url.urlencode(dict(query=expr,start=a-15,end=b,step=5)))['data']['result']
out={}
for expr in [t['expr'] for t in p['targets']]+['lab8_replicas_ready{namespace="carpetshop-lab8",deployment="catalog-service"}','k6_lab8_hits_total{trial="hpa7"}']:
 rows=series(expr)
 out[expr]=rows
 for row in rows:
  v=row['values']
  print(expr[:25],[(t,x) for i,(t,x) in enumerate(v) if i==0 or v[i-1][1]!=x][:5],v[-1])
Path('prometheus.json').write_text(json.dumps(out))
PY
