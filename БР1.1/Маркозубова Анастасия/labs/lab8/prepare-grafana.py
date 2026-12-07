import json
import re
import sys
import math
from collections import defaultdict
from datetime import datetime
from pathlib import Path

root=Path(__file__).parent
streams=[]
def seconds(s):
    return datetime.fromisoformat(s.replace('Z','+00:00')).timestamp()
def push(phase,job,rows):
    streams.append({"stream":{"job":job,"phase":phase,"experiment":"lab8-reference"},
                    "values":[[str(ts*10**9),json.dumps(row)] for ts,row in sorted(rows.items())]})
def quantile(values,p):
    return sorted(values)[math.ceil(len(values)*p)-1]
for phase in ('before','after'):
    buckets=defaultdict(lambda:{'response':[],'errors':[]})
    for line in (root/f'{phase}-raw.jsonl').open(encoding='utf-8-sig'):
        event=json.loads(line)
        if event.get('type')!='Point':continue
        metric=event.get('metric')
        if metric not in ('http_req_failed','http_req_duration'):continue
        data=event['data']; ts=int(seconds(data['time'])//5)*5
        buckets[ts]['errors' if metric=='http_req_failed' else 'response'].append(data['value'])
    push(phase,'lab8-k6',{t:{'p95':quantile(d['response'],.95),'p99':quantile(d['response'],.99),
        'rps':len(d['response'])/5,'errors_pct':100*sum(d['errors'])/max(1,len(d['errors']))}
        for t,d in buckets.items() if d['response']})
    rows={}; t=None
    for line in (root/f'{phase}-pods.txt').read_text(encoding='utf-8-sig').splitlines():
        if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ',line):
            t=int(seconds(line));rows[t]={'ready':0,'cpu_m':0,'ram_mi':0}
        elif t is not None:
            cols=line.split()
            if cols and cols[0]=='reference-service':rows[t]['ready']=int(cols[1].split('/')[0])
            elif len(cols)==3 and cols[0].startswith('reference-service-') and cols[1].endswith('m'):
                rows[t]['cpu_m']+=int(cols[1][:-1]); rows[t]['ram_mi']+=int(cols[2].removesuffix('Mi'))
    push(phase,'lab8-kube',rows)
def query(job,field):
    return f'max_over_time({{job="{job}",experiment="lab8-reference"}} | json | unwrap {field} | __error__="" [12s]) by (phase)'
P={'type':'prometheus','uid':'lab6-prom'}; L={'type':'loki','uid':'lab6-loki'}
panels=[]
def panel(title,ds,unit,exprs):
    i=len(panels)
    panels.append({'id':i+1,'title':title,'type':'timeseries','gridPos':{'x':(i%2)*12,'y':(i//2)*7,'w':12,'h':7},
      'datasource':ds,'fieldConfig':{'defaults':{'unit':unit,'min':0},'overrides':[]},
      'targets':[{'refId':chr(65+j),'datasource':ds,'expr':expr,'queryType':'range','legendFormat':name} for j,(name,expr) in enumerate(exprs)]})
panel('CPU ВМ, %',P,'percent',[('CPU','100 * (1 - avg(rate(node_cpu_seconds_total{job="vm", mode="idle"}[1m])))')])
panel('RAM ВМ, %',P,'percent',[('RAM','100 * (1 - node_memory_MemAvailable_bytes{job="vm"} / node_memory_MemTotal_bytes{job="vm"})')])
panel('Время ответа справочника',L,'ms',[(f'{field} {{{{phase}}}}',query('lab8-k6',field)) for field in ('p95','p99')])
panel('Ошибки HTTP',L,'percent',[('{{phase}}',query('lab8-k6','errors_pct'))])
panel('Запросы в секунду',L,'reqps',[('{{phase}}',query('lab8-k6','rps'))])
panel('CPU pod справочника, mCPU',L,'short',[('{{phase}}',query('lab8-kube','cpu_m'))])
panel('Готовые реплики справочника',L,'short',[('{{phase}}',query('lab8-kube','ready'))])
panel('RAM pod справочника, MiB',L,'short',[('{{phase}}',query('lab8-kube','ram_mi'))])
from datetime import timezone
z=lambda s:datetime.fromtimestamp(s,timezone.utc).isoformat()
times=[int(ts)//10**9 for stream in streams for ts,_ in stream['values']]
dashboard={'uid':'lab8-load','title':'ЛР8. Нагрузка и масштабирование справочника','schemaVersion':41,
 'time':{'from':z(min(times)-10),'to':z(max(times)+15)},'panels':panels}
(root/'grafana-dashboard.json').write_text(json.dumps(dashboard,ensure_ascii=False,indent=2),encoding='utf-8')
(root/'loki-results.json').write_text(json.dumps({'streams':streams}),encoding='utf-8')
