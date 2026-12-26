import json, time
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlencode
s=int(Path('start.time').read_text())
e=int(Path('end.time').read_text())
print(s,e)
def query(q,t):
    params=urlencode(dict(query=q,time=t))
    with urlopen('http://127.0.0.1:9090/api/v1/query?'+params) as r:
        return [float(x['value'][1]) for x in json.load(r)['data']['result']]
for q in ['sum(app_http_requests_total{job="catalog-service",route="/api/v1/carpets",status="200"})','sum(rate(app_http_requests_total{job="catalog-service"}[5m]))','sum(rate(app_http_requests_total{job="catalog-service"}[30s]))','histogram_quantile(0.95,sum by(le)(rate(app_http_request_duration_seconds_bucket{job="catalog-service"}[5m])))','100*(1-avg(rate(node_cpu_seconds_total{mode="idle"}[2m])))','sum(up{job=~".+-service"})']:
    print(q, [query(q,t) for t in (s-1,s+50,e+17)])
