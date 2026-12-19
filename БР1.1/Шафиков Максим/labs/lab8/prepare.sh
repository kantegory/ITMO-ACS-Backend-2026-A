#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
context=${KUBE_CONTEXT:-colima-itmo-lab7}
namespace=jobsearch-perf
k() { kubectl --context "$context" "$@"; }

k get namespace "$namespace" >/dev/null 2>&1 || k create namespace "$namespace"
if [[ -z "$(k -n "$namespace" get secret jobsearch-secrets --ignore-not-found -o name)" ]]; then
  db_password=$(openssl rand -hex 24)
  {
    printf 'POSTGRES_PASSWORD=%s\n' "$db_password"
    printf 'DATABASE_URL=postgres://jobsearch:%s@postgres:5432/jobsearch?sslmode=disable\n' "$db_password"
    printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
  } | k -n "$namespace" create secret generic jobsearch-secrets --from-env-file=/dev/stdin
fi
if [[ -z "$(k -n "$namespace" get secret grafana-secrets --ignore-not-found -o name)" ]]; then
  { printf 'ADMIN_PASSWORD='; openssl rand -hex 24; } |
    k -n "$namespace" create secret generic grafana-secrets --from-env-file=/dev/stdin
fi

if [[ -n "$(k -n "$namespace" get hpa jobsearch-api --ignore-not-found -o name)" ]]; then
  k -n "$namespace" delete hpa jobsearch-api
fi
# Explicitly restore the baseline even after a previous imperative resource patch.
k apply -k workload
k -n "$namespace" set resources deployment/jobsearch-api -c api --requests=cpu=100m,memory=64Mi --limits=cpu=500m,memory=256Mi
k -n "$namespace" scale deployment/jobsearch-api --replicas=1
k -n "$namespace" rollout status statefulset/postgres --timeout=180s
k -n "$namespace" rollout status deployment/jobsearch-api --timeout=180s
k apply -k monitoring
for deployment in perf-prometheus perf-state-metrics perf-grafana; do
  k -n "$namespace" rollout status "deployment/$deployment" --timeout=180s
done
