#!/usr/bin/env python3
"""Create the application secrets once, without printing their values."""

import json
import secrets
import subprocess


def create_if_absent(name, values):
    kubectl = ['kubectl', '-n', 'lab7']
    existing = subprocess.check_output(
        [*kubectl, 'get', 'secret', name, '--ignore-not-found', '-o', 'name'],
        text=True,
    ).strip()
    if existing:
        print(f'{name}: already exists')
        return

    manifest = {
        'apiVersion': 'v1',
        'kind': 'Secret',
        'metadata': {'name': name, 'namespace': 'lab7'},
        'type': 'Opaque',
        'stringData': values,
    }
    subprocess.run([*kubectl, 'create', '-f', '-'],
                   input=json.dumps(manifest), text=True, check=True)


def main():
    create_if_absent('identity-auth', {
        'JWT_SECRET_KEY': secrets.token_hex(32),
        'JWT_REFRESH_SECRET_KEY': secrets.token_hex(32),
        'ADMIN_PASSWORD': secrets.token_hex(24),
    })
    rabbit_user = 'booking'
    rabbit_password = secrets.token_hex(24)
    create_if_absent('rabbitmq-auth', {
        'RABBITMQ_DEFAULT_USER': rabbit_user,
        'RABBITMQ_DEFAULT_PASS': rabbit_password,
        'RABBITMQ_URL': f'amqp://{rabbit_user}:{rabbit_password}@rabbitmq:5672',
    })
    create_if_absent('grafana-auth', {
        'admin-password': secrets.token_hex(24),
    })


if __name__ == '__main__':
    main()
