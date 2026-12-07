#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
mkdir -p .bin
if [[ ! -x .bin/k3d ]]; then
  expected=dbaa79a76ace7f4ca230a1ff41dc7d8a5036a8ad0309e9c54f9bf3836dbe853e
  if ! printf '%s  %s\n' "$expected" '.bin/k3d-linux-amd64' | sha256sum -c --status; then
    curl -fsSL --retry 2 --max-time 480 https://github.com/k3d-io/k3d/releases/download/v5.8.3/k3d-linux-amd64 -o .bin/k3d-linux-amd64
  fi
  printf '%s  %s\n' "$expected" '.bin/k3d-linux-amd64' | sha256sum -c -
  install -m 755 .bin/k3d-linux-amd64 .bin/k3d
fi
if ! sudo -n docker inspect k3d-lab7-server-0 >/dev/null 2>&1; then
  sudo -n .bin/k3d cluster create lab7 --servers 1 --agents 0 \
    --api-port 127.0.0.1:16447 --port '127.0.0.1:18087:30087@loadbalancer' \
    --k3s-arg '--disable=traefik,servicelb,metrics-server@server:0' \
    --kubeconfig-update-default=false --kubeconfig-switch-context=false --timeout 150s
else
  sudo -n .bin/k3d cluster start lab7 --wait
fi
sudo -n docker exec k3d-lab7-server-0 kubectl get nodes
