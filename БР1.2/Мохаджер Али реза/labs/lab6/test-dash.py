import json,time,base64,urllib.request as req,urllib.parse as url
from pathlib import Path
token=base64.b64encode(('admin:'+Path('../grafana.env').read_text().strip().split('=',1)[1]).encode()).decode()
def api(path,post=False):
 r=req.Request('http://127.0.0.1:3000/api/'+path,headers={'Authorization':'Basic '+token},method='POST' if post else 'GET')
 with req.urlopen(r,timeout=20) as res:return json.load(res)
print(api('admin/provisioning/dashboards/reload',True))
time.sleep(2)
d=api('dashboards/uid/carpetshop-lr6')
print(d['meta']['url'],d['meta']['provisioned'])
for p in d['dashboard']['panels']:
 for t in p.get('targets',[]):
  q=t['expr'].replace('$job','.+').replace('$container','.+')
  lok=p['type']=='logs'
  path='loki/loki/api/v1/query_range?' if lok else 'prometheus/api/v1/query?'
  try:
   a=api('datasources/proxy/uid/'+path+url.urlencode(dict(query=q,limit=20)))['data']['result']
   print(p['id'],t['refId'],len(a),'' if lok else [x['value'][1][:7] for x in a])
  except req.HTTPError as e: print('ERROR',p['id'],e.read()[:200])
