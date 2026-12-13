#!/usr/bin/env bash
# Секреты создаются через CLI и в git не попадают (ConfigMap — манифестом, Secret — так).
# Повторный запуск не меняет существующие секреты.
set -euo pipefail
kubectl create namespace rental --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f - >/dev/null
if ! kubectl -n rental get secret app-secrets >/dev/null 2>&1; then
  kubectl -n rental create secret generic app-secrets \
    --from-literal=POSTGRES_PASSWORD="$(openssl rand -hex 16)" \
    --from-literal=RABBITMQ_PASSWORD="$(openssl rand -hex 16)" \
    --from-literal=JWT_SECRET="$(openssl rand -hex 32)" \
    --from-literal=SENTRY_DSN="${SENTRY_DSN:-}"
  echo "secret rental/app-secrets created"
fi
if ! kubectl -n monitoring get secret grafana-admin >/dev/null 2>&1; then
  kubectl -n monitoring create secret generic grafana-admin \
    --from-literal=admin-user=admin --from-literal=admin-password="$(openssl rand -hex 12)"
  echo "secret monitoring/grafana-admin created (пароль: kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d)"
fi
