#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

MODE="${1:?usage: apply-tuning.sh before|after}"
DIR="k8s/${MODE}"

kubectl -n prod patch statefulset postgres --patch-file "${DIR}/postgres-resources.yaml"
kubectl -n prod rollout status statefulset/postgres --timeout=300s
kubectl -n prod patch deployment job-search-api --patch-file "${DIR}/api-resources.yaml"
kubectl -n prod rollout status deployment/job-search-api --timeout=300s
kubectl apply -f "${DIR}/hpa.yaml"

sleep 45
kubectl -n prod get hpa
kubectl -n prod get pods -o wide
kubectl -n prod get deployment job-search-api -o jsonpath='{.spec.template.spec.containers[0].resources}'
echo
kubectl -n prod get statefulset postgres -o jsonpath='{.spec.template.spec.containers[0].resources}'
echo
