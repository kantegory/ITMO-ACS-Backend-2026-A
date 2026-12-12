#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

kubectl apply -f monitoring/01-prometheus.yaml -f monitoring/05-kube-state-metrics.yaml

python3 -c "import json; print(json.dumps({'data': {'lab8.json': open('monitoring/dashboard-lab8.json').read()}}))" > /tmp/dashboard-patch.json
kubectl -n monitoring patch configmap grafana-dashboards --type merge --patch-file /tmp/dashboard-patch.json

kubectl -n monitoring rollout restart deployment/grafana
kubectl -n monitoring rollout status deployment/prometheus --timeout=180s
kubectl -n monitoring rollout status deployment/kube-state-metrics --timeout=180s
kubectl -n monitoring rollout status deployment/grafana --timeout=180s
kubectl -n monitoring get pods
