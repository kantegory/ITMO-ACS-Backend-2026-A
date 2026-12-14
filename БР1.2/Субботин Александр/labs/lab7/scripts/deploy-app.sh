#!/usr/bin/env bash
# Деплой приложения в текущий кластер (kubectl context): секреты, миграции, манифесты,
# ожидание готовности. Используется в up.sh (ЛР7) и в CI (ДЗ8, пробный деплой в kind).
#   OVERLAY=k8s/overlays/local ./scripts/deploy-app.sh
set -euo pipefail
cd "$(dirname "$0")/.."
APP_SRC="../../../../БР1.1/Субботин Александр/labs/lab4-5"
OVERLAY=${OVERLAY:-k8s/overlays/local}

./scripts/create-secrets.sh
# миграции сервисов лежат в исходниках ЛР4 — вне каталога kustomize, поэтому ConfigMap создаётся здесь
kubectl -n rental create configmap postgres-migrations \
  --from-file=user.sql="$APP_SRC/user-service/migrations/001_init.sql" \
  --from-file=property.sql="$APP_SRC/property-service/migrations/001_init.sql" \
  --from-file=booking.sql="$APP_SRC/booking-service/migrations/001_init.sql" \
  --from-file=chat.sql="$APP_SRC/chat-service/migrations/001_init.sql" \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k "$OVERLAY"
kubectl -n rental rollout status statefulset/postgres --timeout=300s
kubectl -n rental rollout status statefulset/rabbitmq --timeout=300s
for d in user-service property-service booking-service chat-service api-gateway; do
  kubectl -n rental rollout status deploy/$d --timeout=300s
done
