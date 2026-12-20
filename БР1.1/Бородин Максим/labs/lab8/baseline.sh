#!/usr/bin/env bash
# Только для отдельного тестового стенда.
set -euo pipefail
cd "$(dirname "$0")"

kubectl -n booking top pods
job=$(kubectl -n booking create -f seed.yaml -o name)
kubectl -n booking wait --for=condition=complete --timeout=150s "$job"
kubectl -n booking delete -f hpa.yaml --ignore-not-found
kubectl -n booking scale deployment -l app.kubernetes.io/part-of=booking --replicas=1
for app in api-gateway auth-service restaurant-service booking-service; do
  kubectl -n booking set resources "deployment/$app" \
    --requests=cpu=100m,memory=64Mi --limits=cpu=150m,memory=128Mi
  kubectl -n booking rollout status "deployment/$app" --timeout=180s
done
kubectl -n booking get deployment
