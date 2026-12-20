#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo update prometheus-community grafana
helm upgrade --install monitor prometheus-community/kube-prometheus-stack \
  --version 96.9.1 -n monitoring --create-namespace -f stack.yaml --wait --timeout 10m

kubectl -n monitoring create configmap booking-loki --from-file=../../lab6/loki.yml \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f loki.yaml -f servicemonitor.yaml
kubectl -n monitoring rollout status deployment/loki --timeout=180s

helm upgrade --install logs grafana/alloy --version 1.17.0 -n monitoring -f alloy.yaml --wait
kubectl -n monitoring create configmap booking-dashboard --from-file=../../lab8/dashboard.json \
  --dry-run=client -o yaml | kubectl label --local -f - grafana_dashboard=1 -o yaml | kubectl apply -f -
