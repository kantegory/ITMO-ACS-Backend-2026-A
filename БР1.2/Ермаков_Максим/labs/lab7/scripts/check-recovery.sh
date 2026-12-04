#!/usr/bin/env bash
# Run on the K3s VM after deploying the lab. This replaces a menu pod and switches PostgreSQL.
set -euo pipefail

namespace=lab7
if [[ ${1:-all} == all || ${1:-all} == menu ]]; then
kubectl -n "$namespace" get deploy menu-service -o wide
before=$(kubectl -n "$namespace" get pods -l app=menu-service -o jsonpath='{.items[0].metadata.name}')
kubectl -n "$namespace" delete pod "$before" --timeout=90s
kubectl -n "$namespace" rollout status deploy/menu-service --timeout=90s
after=$(kubectl -n "$namespace" get pods -l app=menu-service -o jsonpath='{.items[0].metadata.name}')
test "$before" != "$after"
printf 'menu-service: %s -> %s\n' "$before" "$after"
fi

if [[ ${1:-all} == menu ]]; then
  exit 0
fi
if [[ ${1:-all} != postgres && ${1:-all} != all ]]; then
  printf 'Usage: %s [all|menu|postgres]\n' "$0" >&2
  exit 1
fi

primary=$(kubectl -n "$namespace" get cluster postgres -o jsonpath='{.status.currentPrimary}')
standby=$(kubectl -n "$namespace" get pods -l cnpg.io/cluster=postgres -o name \
  | sed 's@^pod/@@' | grep -Fxv "$primary")
[[ $primary =~ ^postgres-[0-9]+$ && $standby =~ ^postgres-[0-9]+$ ]]

streaming=$(kubectl -n "$namespace" exec "$primary" -- psql -d postgres -Atc \
  "SELECT count(*) FROM pg_stat_replication WHERE state = 'streaming'")
test "$streaming" = 1
kubectl -n "$namespace" exec "$primary" -- psql -d postgres -c \
  'SELECT application_name, state, sync_state FROM pg_stat_replication'

kubectl cnpg promote postgres "$standby" -n "$namespace"
kubectl -n "$namespace" wait --for=jsonpath="{.status.currentPrimary}=$standby" cluster/postgres --timeout=180s
kubectl -n "$namespace" wait --for=condition=Ready cluster/postgres --timeout=180s
printf 'postgres-rw: %s -> %s\n' "$primary" "$standby"
kubectl -n "$namespace" get endpointslice -l kubernetes.io/service-name=postgres-rw \
  -o 'custom-columns=ENDPOINTSLICE:.metadata.name,BACKEND:.endpoints[0].targetRef.name'
kubectl -n "$namespace" exec "$standby" -- psql -d postgres -c \
  'SELECT pg_is_in_recovery() AS primary_in_recovery'
kubectl -n "$namespace" get cluster postgres
