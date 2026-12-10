#!/usr/bin/env python3
"""Refresh the host's log file list and K3s readiness snapshot."""
import json
import subprocess
import time
from pathlib import Path

runtime = Path(__file__).resolve().parent / 'runtime'

def output(*args):
    return subprocess.check_output(args, text=True, timeout=12)

def replace(path, text):
    temp = path.with_suffix('.tmp')
    temp.write_text(text)
    temp.chmod(0o644)
    temp.replace(path)

ids = output('docker', 'ps', '-q').split()
targets = []
if ids:
    for container in json.loads(output('docker', 'inspect', *ids)):
        name = container['Name'].lstrip('/')
        log = container['LogPath']
        if log.startswith('/var/lib/docker/containers/'):
            labels = {'__path__': log.replace('/var/lib/docker/containers', '/logs/docker', 1),
                      'runtime': 'docker', 'container': name}
            targets.append({'targets': ['localhost'], 'labels': labels})
replace(runtime / 'docker.json', json.dumps(targets))
deploy = json.loads(output('docker', 'exec', 'k3d-recipes-vk-server-0',
                           'kubectl', '-n', 'recipes', 'get', 'deploy', '-o', 'json'))
ready = {o['metadata']['name']: (o['status'].get('readyReplicas', 0) > 0) for o in deploy['items']}
lines = [f'recipe_ready{{service="{s}"}} {int(ready.get(s, False))}' for s in
         ('api-gateway','auth-service','recipe-service','interaction-service')]
lines.append(f'recipe_snapshot_seconds {int(time.time())}')
replace(runtime / 'metrics/recipes.prom', '\n'.join(lines)+'\n')
