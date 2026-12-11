#!/usr/bin/env python3
"""Forced SSH command: accept only a SHA-tagged release from GitHub Actions."""
import fcntl, json, os, pathlib, re, subprocess, sys, tarfile, tempfile, time, urllib.request

match=re.fullmatch(r'release ([0-9a-f]{40})',os.environ.get('SSH_ORIGINAL_COMMAND',''))
if not match: raise SystemExit('Expected: release <40-character commit SHA>')
sha=match[1]
state=pathlib.Path('/var/lib/restaurant'); state.mkdir(mode=0o700,parents=True,exist_ok=True)
lock=(state/'deploy.lock').open('w'); fcntl.flock(lock,fcntl.LOCK_EX)
release=pathlib.Path('/opt/restaurant/releases')/sha
release.mkdir(parents=True,mode=0o700,exist_ok=True)
env=dict(os.environ,KUBECONFIG='/etc/rancher/k3s/k3s.yaml',PATH='/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin')
def run(args,**kwargs):
    subprocess.run(args,cwd=release,env=env,check=True,timeout=1800,**kwargs)
registry=release/'registry.json'
try:
    with tempfile.TemporaryFile() as archive:
        total=0
        while chunk:=sys.stdin.buffer.read(65536):
            total+=len(chunk)
            if total>32*1024*1024: raise RuntimeError('Release archive exceeds 32 MiB')
            archive.write(chunk)
        archive.seek(0)
        with tarfile.open(fileobj=archive,mode='r:gz') as tar:
            members=tar.getmembers()
            for member in members:
                path=pathlib.PurePosixPath(member.name)
                if path.is_absolute() or '..' in path.parts or not (member.isfile() or member.isdir()):
                    raise RuntimeError('Unsafe archive member')
                if path.parts[0] not in ('ansible','chart','monitoring','scripts','registry.json','image-owner.txt'):
                    raise RuntimeError('Unexpected archive member')
            tar.extractall(release,members=members,filter='data')
    owner=(release/'image-owner.txt').read_text().strip()
    if not re.fullmatch(r'[a-z0-9][a-z0-9._-]*',owner): raise RuntimeError('Invalid registry owner')
    print('Provisioning the small VM profile through Ansible',flush=True)
    run(['/opt/restaurant-validation/venv/bin/ansible-playbook','-i','ansible/inventory/cloud.yml','-c','local',
         '-e','@ansible/small-vm.yml','ansible/site.yml'])
    run(['bash','scripts/create-secrets.sh'])
    secret=subprocess.run(['kubectl','-n','restaurant','create','secret','generic','ghcr-pull',
                          '--type=kubernetes.io/dockerconfigjson','--from-file=.dockerconfigjson='+str(registry),
                          '--dry-run=client','-o','json'],env=env,check=True,capture_output=True).stdout
    run(['kubectl','apply','-f','-'],input=secret)
    registry.unlink(missing_ok=True)
    print('Installing all six services, databases and Kafka',flush=True)
    run(['helm','upgrade','--install','restaurant','chart','-n','restaurant','-f','chart/values-small-vm.yaml',
         '--set-string','image.repository=ghcr.io/'+owner,'--set-string','image.tag='+sha,
         '--wait','--timeout','20m'])
    print('Installing every monitoring component',flush=True)
    run(['/opt/restaurant-validation/venv/bin/python','monitoring/render-small.py','monitoring-small.yaml'])
    run(['bash','monitoring/install.sh',str(release/'monitoring-small.yaml')])
    run(['kubectl','-n','monitoring','wait','--for=condition=available','deployment','--all','--timeout=600s'])
    run(['kubectl','-n','monitoring','rollout','status','daemonset/node-exporter','--timeout=180s'])
    run(['kubectl','-n','restaurant','get','deployments,statefulsets,hpa,pods','-o','wide'])
    (state/'last-release.json').write_text(json.dumps({'sha':sha,'api_port':30080,'completed_at':time.time()}))
    print('Release complete: API http://2.56.123.58:30080',flush=True)
finally:
    registry.unlink(missing_ok=True)
