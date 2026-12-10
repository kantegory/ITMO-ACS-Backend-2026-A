#!/usr/bin/env bash
set -euo pipefail
VERSION="${K6_VERSION:-1.4.0}"
curl -fsSL -o /tmp/k6.tgz "https://github.com/grafana/k6/releases/download/v${VERSION}/k6-v${VERSION}-linux-amd64.tar.gz"
tar -xzf /tmp/k6.tgz -C /tmp
sudo install -m 0755 "/tmp/k6-v${VERSION}-linux-amd64/k6" /usr/local/bin/k6
k6 version
