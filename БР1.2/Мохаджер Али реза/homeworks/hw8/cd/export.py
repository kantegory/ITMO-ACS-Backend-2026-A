"""Export a pinned GHCR manifest and its original compressed layers for K3s."""
import hashlib
import json
import os
import pathlib
import sys
import tempfile
import tarfile
from concurrent.futures import ThreadPoolExecutor

import requests

image, digest = sys.argv[1].split('@')
repo = image.removeprefix('ghcr.io/')
token = requests.get('https://ghcr.io/token', params={
    'scope': f'repository:{repo}:pull', 'service': 'ghcr.io'
}, auth=(os.environ['GITHUB_ACTOR'], os.environ.pop('PULL_TOKEN')), timeout=30)
token.raise_for_status()
headers = {'Authorization': 'Bearer ' + token.json()['token'],
           'Accept': 'application/vnd.docker.distribution.manifest.v2+json'}


def download(item):
    ref = item['digest']
    kind = 'manifests' if ref == digest else 'blobs'
    r = requests.get(f'https://ghcr.io/v2/{repo}/{kind}/{ref}', headers=headers, timeout=90)
    r.raise_for_status()
    data = r.content
    sha = hashlib.sha256(data).hexdigest()
    if ref != 'sha256:' + sha or len(data) != item.get('size', len(data)):
        raise ValueError('GHCR content mismatch')
    (blobs / sha).write_bytes(data)
    return data


with tempfile.TemporaryDirectory() as tmp:
    root = pathlib.Path(tmp)
    blobs = root / 'blobs/sha256'
    blobs.mkdir(parents=True)
    raw = download({'digest': digest})
    manifest = json.loads(raw)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(download, [manifest['config'], *manifest['layers']]))
    entry = dict(mediaType=manifest['mediaType'], digest=digest, size=len(raw),
                 annotations={'io.containerd.image.name': image + ':sha256-' + digest[7:]})
    (root / 'index.json').write_text(json.dumps(dict(schemaVersion=2, manifests=[entry])))
    (root / 'oci-layout').write_text('{"imageLayoutVersion":"1.0.0"}')
    with tarfile.open(sys.argv[2], 'w') as archive:
        for path in root.iterdir():
            archive.add(path, arcname=path.name)
    print('GHCR verified', image, digest)
