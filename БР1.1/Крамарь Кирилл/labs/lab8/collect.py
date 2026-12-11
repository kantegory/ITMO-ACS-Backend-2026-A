"""Publish temporary Kubernetes measurements to the existing node_exporter."""
import json
import os
import subprocess
import time
from pathlib import Path

path = Path('/opt/itmo-lr6/runtime/metrics/lab8.prom')
kubectl = ['docker', 'exec', 'k3d-recipes-vk-server-0', 'kubectl', '-n', 'recipes']
def get(*args):
    return json.loads(subprocess.check_output([*kubectl, *args], timeout=10))

def scale(value, units):
    for suffix, factor in units.items():
        if value.endswith(suffix):
            return float(value[:-len(suffix)]) * factor
    return float(value)

def snapshot():
    lines = []
    metrics = get('get', '--raw', '/apis/metrics.k8s.io/v1beta1/namespaces/recipes/pods')
    for item in metrics['items']:
        for container in item['containers']:
            name = container['name']
            pod = item['metadata']['name']
            labels = f'pod="{pod}",container="{name}"'
            cpu = scale(container['usage']['cpu'], {'n':1e-9, 'u':1e-6, 'm':1e-3})
            memory = scale(container['usage']['memory'], {'Ki':1024, 'Mi':1024**2, 'Gi':1024**3})
            lines.extend([f'lab8_cpu_cores{{{labels}}} {cpu}', f'lab8_memory_bytes{{{labels}}} {memory}'])
    for item in get('get', 'deploy', '-o', 'json')['items']:
        lines.append('lab8_ready_replicas{deployment="%s"} %d' % (item['metadata']['name'], item['status'].get('readyReplicas', 0)))
    temp = path.with_suffix('.tmp')
    temp.write_text('\n'.join(lines)+'\n')
    os.replace(temp,path)

if __name__ == '__main__':
    end = time.monotonic() + 5400
    try:
        while time.monotonic() < end and not Path('/opt/itmo-lr8/stop').exists():
            snapshot()
            time.sleep(8)
    finally:
        path.unlink(missing_ok=True)
