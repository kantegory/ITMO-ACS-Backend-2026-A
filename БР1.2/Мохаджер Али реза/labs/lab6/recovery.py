from urllib.request import urlopen,Request
from urllib.parse import urlencode
import time,subprocess,base64,json
from pathlib import Path
token=base64.b64encode(('admin:'+Path('/root/lab6/grafana.env').read_text().strip().split('=',1)[1]).encode()).decode()
def api(path):
 with urlopen(Request('http://127.0.0.1:3000/api/'+path,headers={'Authorization':'Basic '+token}),timeout=10) as r:return json.load(r)
p={i['id']:i for i in api('dashboards/uid/carpetshop-lr6')['dashboard']['panels']}
assert 'debug|trace' in p[17]['targets'][0]['expr']
def check(state):
 for i in range(24):
  t=int(time.time())
  def query(n,k=0):
   q=p[n]['targets'][k]['expr'].replace('$job','.+')
   return api('datasources/proxy/uid/prometheus/api/v1/query?'+urlencode(dict(query=q,time=t)))['data']['result']
  jobs={v['metric']['job']:v['value'][1] for v in query(11)}
  if len(jobs)==5 and jobs.get('review-service')==state and list(jobs.values()).count('1')==4+int(state):
   print(t*1000,time.strftime('%T',time.gmtime(t)),jobs,'total',query(10)[0]['value'][1],flush=True)
   return
  time.sleep(3)
 raise RuntimeError('timeout')
def run(*a):subprocess.run(a,check=True)
check('1')
run('systemd-run','--on-active=150s','/usr/bin/docker','start','carpetshop-review-service-1')
try:
 run('docker','compose','stop','review-service')
 check('0')
 time.sleep(18)
 check('0')
finally:
 run('docker','compose','start','review-service')
check('1')
run('docker','compose','exec','-T','api-gateway','wget','-qO-','http://review-service:3005/health')
