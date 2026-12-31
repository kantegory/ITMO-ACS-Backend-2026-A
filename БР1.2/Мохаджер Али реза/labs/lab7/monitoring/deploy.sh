#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
k(){ sudo kubectl -n monitoring "$@"; }
sudo kubectl create namespace monitoring --dry-run=client -o yaml | sudo kubectl apply -f -
if ! k get secret grafana >/dev/null 2>&1; then
  openssl rand -hex 24 | tr -d '\n' | k create secret generic grafana --from-file=password=/dev/stdin
fi
sudo kubectl apply -f stack.json
k rollout status deploy/lr7 --timeout=150s
k get pods

