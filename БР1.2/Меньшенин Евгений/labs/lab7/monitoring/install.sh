#!/usr/bin/env bash
set -euo pipefail
dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
kubectl get namespace monitoring >/dev/null 2>&1 || kubectl create namespace monitoring
if ! kubectl -n monitoring get secret monitoring-secrets >/dev/null 2>&1; then
  umask 077
  secret_file=$(mktemp)
  trap 'rm -f "$secret_file"' EXIT
  printf 'admin-password=%s\n' "$(openssl rand -hex 32)" > "$secret_file"
  kubectl -n monitoring create secret generic monitoring-secrets --from-env-file="$secret_file"
fi
kubectl apply -f "${1:-$dir/stack.yaml}"
kubectl -n monitoring rollout status deployment/prometheus --timeout=600s
kubectl -n monitoring rollout status deployment/grafana --timeout=600s
