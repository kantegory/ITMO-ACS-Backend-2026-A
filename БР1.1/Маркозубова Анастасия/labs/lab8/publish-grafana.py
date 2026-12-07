import base64,json,subprocess
from pathlib import Path
from urllib.request import Request,urlopen

root=Path(__file__).parent
loki_ip=subprocess.check_output(['sudo','-n','docker','inspect','--format','{{(index .NetworkSettings.Networks "backend-monitoring_default").IPAddress}}','backend-monitoring-loki-1'],text=True).strip()
def post(url,data,headers):
    with urlopen(Request(url,data=data,headers={'Content-Type':'application/json',**headers}),timeout=10) as result:
        return result.read().decode()
post(f'http://{loki_ip}:3100/loki/api/v1/push',(root/'loki-results.json').read_bytes(),{})
env=(Path.home()/'backend-monitoring'/'.env').read_text().splitlines()
password=next(line.split('=',1)[1] for line in env if line.startswith('GRAFANA_ADMIN_PASSWORD='))
auth={'Authorization':'Basic '+base64.b64encode(('admin:'+password).encode()).decode()}
dashboard=json.loads((root/'grafana-dashboard.json').read_text())
print(post('http://127.0.0.1:3030/api/dashboards/db',json.dumps({'dashboard':dashboard,'overwrite':True}).encode(),auth))

from urllib.parse import urlencode
from datetime import datetime
import math
base='http://127.0.0.1:3030'
def get(path,params=None):
    if params:path+='?'+urlencode(params)
    with urlopen(Request(base+path,headers=auth),timeout=15) as result:
        return json.load(result)
start=int(datetime.fromisoformat(dashboard['time']['from']).timestamp())
end=int(datetime.fromisoformat(dashboard['time']['to']).timestamp())
summary=[]
for panel in dashboard['panels']:
    ds=panel['datasource']
    for target in panel['targets']:
        route='/api/datasources/proxy/uid/'+ds['uid']+('/loki' if ds['type']=='loki' else '')+'/api/v1/query_range'
        factor=10**9 if ds['type']=='loki' else 1
        resp=get(route, {'query':target['expr'],'start':start*factor,'end':end*factor,'step':5})
        series=resp['data']['result']
        assert series, panel['title']
        values=[float(v) for record in series for _,v in record['values'] if math.isfinite(float(v))]
        summary.append({'panel':panel['title'],'series':len(series),'max':max(values),'min':min(values)})
(root/'grafana-proof.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
print(json.dumps(summary,ensure_ascii=False,indent=2))
