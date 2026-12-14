#!/usr/bin/env bash
# ЛР7: поднять стенд целиком — кластер kind, ingress-nginx, cert-manager, metrics-server,
# мониторинг (Prometheus, Grafana, Loki, Promtail, blackbox) и приложение.
set -euo pipefail
cd "$(dirname "$0")/.."
APP_SRC="../../../../БР1.1/Субботин Александр/labs/lab4-5"
CLUSTER=rental

INGRESS_NGINX_VERSION=4.15.0
CERT_MANAGER_VERSION=v1.21.2
METRICS_SERVER_VERSION=3.13.1
KPS_VERSION=96.1.0
BLACKBOX_VERSION=12.0.0
LOKI_VERSION=7.6.0
PROMTAIL_VERSION=6.17.0

step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }

step "кластер kind"
kind get clusters | grep -qx "$CLUSTER" || kind create cluster --config kind/cluster.yaml
kubectl config use-context "kind-$CLUSTER" >/dev/null

step "helm-репозитории"
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx >/dev/null
helm repo add jetstack https://charts.jetstack.io >/dev/null
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/ >/dev/null
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null
helm repo add grafana https://grafana.github.io/helm-charts >/dev/null
helm repo update >/dev/null

step "секреты (CLI)"
./scripts/create-secrets.sh

step "ingress-nginx, cert-manager, metrics-server"
# ServiceMonitor включается позже, когда появятся CRD Prometheus Operator
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx --version "$INGRESS_NGINX_VERSION" \
  -n ingress-nginx --create-namespace -f helm/ingress-nginx.yaml \
  --set controller.metrics.serviceMonitor.enabled=false --wait --timeout 5m
helm upgrade --install cert-manager jetstack/cert-manager --version "$CERT_MANAGER_VERSION" \
  -n cert-manager --create-namespace --set crds.enabled=true --wait --timeout 5m
helm upgrade --install metrics-server metrics-server/metrics-server --version "$METRICS_SERVER_VERSION" \
  -n kube-system -f helm/metrics-server.yaml --wait --timeout 5m
kubectl apply -f k8s/cluster/cert-issuer.yaml
kubectl -n cert-manager wait certificate/rental-ca --for=condition=Ready --timeout=120s

step "мониторинг"
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack --version "$KPS_VERSION" \
  -n monitoring -f helm/kube-prometheus-stack.yaml --wait --timeout 10m
# ingress-nginx с ServiceMonitor ставится после CRD Prometheus Operator
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx --version "$INGRESS_NGINX_VERSION" \
  -n ingress-nginx -f helm/ingress-nginx.yaml --wait --timeout 5m
helm upgrade --install blackbox prometheus-community/prometheus-blackbox-exporter --version "$BLACKBOX_VERSION" \
  -n monitoring -f helm/blackbox.yaml --wait
helm upgrade --install loki grafana/loki --version "$LOKI_VERSION" -n monitoring -f helm/loki.yaml --wait --timeout 10m
helm upgrade --install promtail grafana/promtail --version "$PROMTAIL_VERSION" -n monitoring -f helm/promtail.yaml --wait --timeout 10m
# дашборд ЛР6 — тот же JSON, подхватывается sidecar'ом Grafana
kubectl -n monitoring create configmap rental-dashboard \
  --from-file=rental-overview.json="$APP_SRC/monitoring/grafana/dashboards/rental-overview.json" \
  --dry-run=client -o yaml | kubectl label --local -f - grafana_dashboard=1 -o yaml | kubectl apply -f -

step "приложение"
TAG=lab7 ./scripts/build-images.sh
# секреты, миграции, манифесты, ожидание готовности — тот же скрипт использует CI (ДЗ8)
./scripts/deploy-app.sh

step "готово"
kubectl -n rental get pods -o wide
echo
echo "API:     https://rental.localtest.me/health  (сертификат локального CA — curl -k)"
echo "Swagger: https://rental.localtest.me/api-docs"
echo "Grafana: https://grafana.localtest.me  (admin / пароль: kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d)"
