#!/usr/bin/python3
"""Restricted SSH entry point for the six application Deployments in lab7."""

import base64
import fcntl
import json
import os
import re
import subprocess
import sys


KUBECTL = ['/usr/local/bin/kubectl', '--kubeconfig=/etc/hw8-deploy/kubeconfig',
           '--cache-dir=/var/lib/hw8-deploy/run/kube-cache', '-n', 'lab7']
KUBECTL_ENV = {**os.environ, 'K3S_CONFIG_FILE': '/dev/null'}
DEPLOYMENTS = ('identity-service', 'catalog-service', 'menu-service',
               'reservation-service', 'review-service', 'api-gateway')
REGISTRY_IMAGE = 'ghcr.io/cheroit/itmo-acs-backend-2026-a/restaurant-booking'
PULL_SECRETS = ('hw8-ghcr-a', 'hw8-ghcr-b')
PUBLIC_URL = 'https://31-76-75-202.sslip.io'
LOCK = '/var/lib/hw8-deploy/run/release.lock'


def kubectl(*args, body=None, capture=False, timeout=40):
    return subprocess.run(
        [*KUBECTL, *args], input=json.dumps(body) if body is not None else None,
        text=True, capture_output=capture, check=True, timeout=timeout, env=KUBECTL_ENV,
    ).stdout


def get_deployments():
    result = json.loads(kubectl('get', 'deployment', *DEPLOYMENTS, '-o', 'json', capture=True))
    snapshots = {}
    for item in result['items']:
        name = item['metadata']['name']
        template = item['spec']['template']['spec']
        index, container = next((i, c) for i, c in enumerate(template['containers']) if c['name'] == 'app')
        snapshots[name] = (index, container['image'], template.get('imagePullSecrets', []))
    if set(snapshots) != set(DEPLOYMENTS):
        raise RuntimeError('One of the application Deployments is missing')
    return snapshots


def patch_app(name, index, image, secrets):
    kubectl('patch', 'deployment', name, '--type=json', '--patch-file=/dev/stdin', body=[
        {'op': 'test', 'path': f'/spec/template/spec/containers/{index}/name', 'value': 'app'},
        {'op': 'replace', 'path': f'/spec/template/spec/containers/{index}/image', 'value': image},
        {'op': 'add', 'path': '/spec/template/spec/imagePullSecrets', 'value': secrets},
    ])


def wait_rollout(name):
    kubectl('rollout', 'status', 'deployment/' + name, '--timeout=150s', timeout=165)


def check_https():
    for path in ('/health', '/api/v1/restaurants'):
        result = subprocess.run(
            ['/usr/bin/curl', '--fail', '--silent', '--show-error', '--retry', '4',
             '--retry-all-errors', '--retry-max-time', '25', '--connect-timeout', '5',
             '--max-time', '8', '--output', '/dev/null', '--write-out', '%{http_code}', PUBLIC_URL + path],
            text=True, capture_output=True, check=True, timeout=40,
        )
        if result.stdout != '200':
            raise RuntimeError(f'{path} returned HTTP {result.stdout}')
        print(f'{path}: HTTP 200', flush=True)


def inactive_pull_secret(snapshots):
    slots = {
        tuple(s['name'] for s in configuration[2] if s['name'] in PULL_SECRETS)
        for configuration in snapshots.values()
    }
    if len(slots) != 1:
        raise RuntimeError('Application Deployments disagree on the active GHCR secret. Inspect them before retrying.')
    active = slots.pop()
    if len(active) > 1:
        raise RuntimeError('Multiple GHCR secrets are active on a Deployment')
    return PULL_SECRETS[1] if active == (PULL_SECRETS[0],) else PULL_SECRETS[0]


def update_pull_secret(name, username, token):
    auth = base64.b64encode(f'{username}:{token}'.encode()).decode()
    config = json.dumps({'auths': {REGISTRY_IMAGE: {'auth': auth}}}).encode()
    patch = {'data': {'.dockerconfigjson': base64.b64encode(config).decode()}}
    try:
        kubectl('patch', 'secret', name, '--type=merge', '--patch-file=/dev/stdin', body=patch, capture=True)
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        # kubectl admission errors can include the input. Keep credentials out of CI logs.
        raise RuntimeError(f'Could not refresh {name}') from None


def restore(snapshots, attempted):
    failed = []
    for name in reversed(attempted):
        try:
            patch_app(name, *snapshots[name])
        except (RuntimeError, subprocess.SubprocessError):
            failed.append(name)
    for name in attempted:
        if name not in failed:
            try:
                wait_rollout(name)
            except (RuntimeError, subprocess.SubprocessError):
                failed.append(name)
    if failed:
        raise RuntimeError(f'Rollback needs operator attention for: {", ".join(failed)}')
    check_https()
    print('Previous images and pull secrets restored.', flush=True)


def release(image, credentials=None):
    # The administrator can call this function locally to rehearse with a cached image.
    # The SSH entry point below accepts only a GHCR digest and requires read credentials.
    with open(LOCK, 'a', encoding='utf-8') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise RuntimeError('Another release is already running') from None
        snapshots = get_deployments()
        slot = None
        if credentials:
            slot = inactive_pull_secret(snapshots)
            update_pull_secret(slot, *credentials)
        attempted = []
        try:
            for name in DEPLOYMENTS:
                index, _, existing = snapshots[name]
                secrets = [entry for entry in existing if entry['name'] not in PULL_SECRETS]
                if slot:
                    secrets.append({'name': slot})
                attempted.append(name)
                patch_app(name, index, image, secrets)
            for name in DEPLOYMENTS:
                wait_rollout(name)
            check_https()
        except (RuntimeError, subprocess.SubprocessError):
            print('Release failed. Restoring previous images.', file=sys.stderr, flush=True)
            restore(snapshots, attempted)
            raise
        print(f'Release ready: {image}', flush=True)


def main():
    command = os.environ.get('SSH_ORIGINAL_COMMAND', '')
    if command == 'probe':
        snapshots = get_deployments()
        for name in DEPLOYMENTS:
            print(f'{name}: {snapshots[name][1]}', flush=True)
        check_https()
        return

    match = re.fullmatch(r'deploy (sha256:[0-9a-f]{64})', command)
    if match is None:
        raise RuntimeError('Allowed commands: probe, deploy sha256:<64 hex digits>')
    username = sys.stdin.readline(128).strip()
    token = sys.stdin.readline(4096).strip()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]{0,38}', username):
        raise RuntimeError('Expected GitHub account name')
    if not re.fullmatch(r'[A-Za-z0-9_.-]{10,4094}', token):
        raise RuntimeError('Missing or invalid GHCR read token')
    release(f'{REGISTRY_IMAGE}@{match[1]}', (username, token))


if __name__ == '__main__':
    try:
        main()
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(f'HW8 deployment: {error}', file=sys.stderr)
        sys.exit(1)
