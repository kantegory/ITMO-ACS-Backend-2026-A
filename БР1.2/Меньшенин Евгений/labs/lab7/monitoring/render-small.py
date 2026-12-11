"""Keep every monitoring component, using a bounded single-node resource profile."""
from pathlib import Path
import sys, yaml, hashlib, json

here=Path(__file__).resolve().parent
resources={
 'prometheus':('64Mi','192Mi'), 'loki':('64Mi','192Mi'),
 'grafana':('64Mi','384Mi'), 'alloy':('32Mi','256Mi'),
 'node-exporter':('16Mi','48Mi'), 'kube-state-metrics':('16Mi','48Mi'),
 'blackbox':('8Mi','32Mi'),
}
cpu_requests={'prometheus':'25m','loki':'25m','grafana':'50m','alloy':'25m',
              'node-exporter':'10m','kube-state-metrics':'10m','blackbox':'10m'}
docs=list(yaml.safe_load_all((here/'stack.yaml').read_text()))
for obj in docs:
    name=obj['metadata']['name']
    if obj['kind'] in ('Deployment','DaemonSet') and name in resources:
        request,limit=resources[name]
        c=obj['spec']['template']['spec']['containers'][0]
        c['resources']={'requests':{'cpu':cpu_requests[name],'memory':request},'limits':{'cpu':'500m','memory':limit}}
        c.setdefault('env',[]).append({'name':'GOMEMLIMIT','value':str(int(int(limit[:-2])*0.7))+'MiB'})
        if name=='prometheus':
            c['args']=[a.replace('retention.time=4d','retention.time=1d') for a in c['args']]
            c['args']+=['--query.max-concurrency=2','--query.max-samples=1000000']
        elif name=='grafana':
            c['env'] += [{'name':'GF_ANALYTICS_REPORTING_ENABLED','value':'false'},
                         {'name':'GF_ANALYTICS_CHECK_FOR_UPDATES','value':'false'}]
        elif name=='node-exporter':
            # This single-node profile uses the default K3s CNI bridge.
            c['args']+=['--web.listen-address=10.42.0.1:9100']
            c['readinessProbe']['tcpSocket']['host']='10.42.0.1'
    if obj['kind']=='ConfigMap' and name=='prometheus':
        config=yaml.safe_load(obj['data']['prometheus.yml'])
        config['global']['scrape_interval']='30s'
        for job in config['scrape_configs']:
            if job['job_name']=='nodes':
                job['relabel_configs'].append({'target_label':'__address__','replacement':'10.42.0.1:9100'})
        obj['data']['prometheus.yml']=yaml.safe_dump(config,sort_keys=False)
    if obj['kind']=='ConfigMap' and name=='loki':
        config=yaml.safe_load(obj['data']['config.yaml'])
        config['limits_config']['retention_period']='24h'
        config['ingester']={'chunk_target_size':262144,'max_chunk_age':'30m'}
        obj['data']['config.yaml']=yaml.safe_dump(config,sort_keys=False)
    if obj['kind']=='PersistentVolumeClaim':
        obj['spec']['resources']['requests']['storage']='1Gi'
yaml.SafeDumper.add_representer(str,lambda d,s:d.represent_scalar('tag:yaml.org,2002:str',s,style='|' if '\n' in s else None))
configs={obj['metadata']['name']:obj['data'] for obj in docs if obj['kind']=='ConfigMap'}
for obj in docs:
    if obj['kind'] not in ('Deployment','DaemonSet'): continue
    template=obj['spec']['template']
    names=[v['configMap']['name'] for v in template['spec'].get('volumes',[]) if 'configMap' in v]
    if names:
        data=json.dumps({n:configs[n] for n in names},sort_keys=True).encode()
        template.setdefault('metadata',{}).setdefault('annotations',{})['checksum/config']=hashlib.sha256(data).hexdigest()

Path(sys.argv[1]).write_text(yaml.safe_dump_all(docs,sort_keys=False))
