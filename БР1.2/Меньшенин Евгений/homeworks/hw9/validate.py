"""Validate actual contracts and deployment relationships, locally and in CI."""
from pathlib import Path
import json
import sys
import yaml
from openapi_spec_validator import validate

here = Path(__file__).resolve().parent
student = here.parents[1]
for name in ('public-api.yaml', 'internal-api.yaml'):
    path = student / 'labs/lab2/openapi' / name
    validate(yaml.safe_load(path.read_text(encoding='utf-8')))
    print(f'OpenAPI valid: {name}')
collection = json.loads((here / 'restaurant-cloud.postman_collection.json').read_text(encoding='utf-8'))
assert len(collection['item']) >= 10, 'Missing the business flow in Postman'
assert all(any(e['listen']=='test' for e in item.get('event',[])) for item in collection['item']), 'Missing Postman assertions'
values = yaml.safe_load((student / 'labs/lab7/chart/values.yaml').read_text(encoding='utf-8'))
assert len(values['services']) == 6
assert len({s['port'] for s in values['services']}) == 6
assert len([s for s in values['services'] if s.get('database')]) == 5
assert values['autoscaling']['minReplicas'] >= 2
monitoring = list(yaml.safe_load_all((student / 'labs/lab7/monitoring/stack.yaml').read_text(encoding='utf-8')))
assert any(d['kind']=='DaemonSet' for d in monitoring)
assert any(d['kind']=='ConfigMap' and d['metadata']['name']=='grafana-dashboard' for d in monitoring)
if len(sys.argv) > 1:
    manifests = list(yaml.safe_load_all(Path(sys.argv[1]).read_text(encoding='utf-8-sig')))
    manifests = [d for d in manifests if d]
    deployments = {d['metadata']['name']: d for d in manifests if d['kind']=='Deployment'}
    hpas = [d for d in manifests if d['kind']=='HorizontalPodAutoscaler']
    assert len(deployments) == len(hpas) == 6
    assert len([d for d in manifests if d['kind']=='StatefulSet']) == 6
    for service in values['services']:
        pod = deployments[service['name']]['spec']['template']['spec']
        container = pod['containers'][0]
        assert container['ports'][0]['containerPort'] == service['port']
        assert all(p in container for p in ('startupProbe','readinessProbe','livenessProbe','resources'))
        names = [e['name'] for e in container['env']]
        assert len(names) == len(set(names)), f'Duplicate environment variable: {service["name"]}'
        for env in container['env']:
            if 'value' in env:
                assert isinstance(env['value'], str), f'Non-string env var: {env}'
        assert container['resources']['requests']['cpu']
    for hpa in hpas:
        assert hpa['spec']['scaleTargetRef']['name'] in deployments
    print(f'Rendered deployment relationships valid: {len(manifests)} resources')
print('Contract and infrastructure checks passed')
