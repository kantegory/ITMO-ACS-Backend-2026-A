#!/bin/bash
set -euo pipefail

export PATH="$HOME/.local/bin:$PATH"

REPO_DIR="/opt/yriy_project/ITMO-ACS-Backend-2026-A/БР1.2/Михайлов_Юрий/labs/lab7"
CLUSTER_NAME="rental"
BRANCH="hw8"
TAG="${1:-local}"
ROLLOUT_TIMEOUT="600s"

cd "$REPO_DIR"

git fetch origin hw8
git reset --hard origin/hw8

# 0. Кластер: если нет — создаём, если есть но не отвечает — стартуем
echo "===> [0/6] Проверяем кластер '$CLUSTER_NAME'"

if ! k3d cluster list | grep -q "^$CLUSTER_NAME "; then
  echo "Кластер не найден, создаём..."
  k3d cluster create "$CLUSTER_NAME" \
    --api-port 6444 \
    -p "127.0.0.1:8000:8000@loadbalancer" \
    --agents 1 \
    --k3s-arg "--disable=traefik@server:0"
else
  echo "Кластер '$CLUSTER_NAME' найден."
  # Проверяем, отвечает ли API. Если нет - стартуем.
  if ! kubectl get nodes >/dev/null 2>&1; then
    echo "API не отвечает — стартуем кластер..."
    k3d cluster start "$CLUSTER_NAME"
  else
    echo "Кластер уже отвечает, старт не нужен."
  fi
fi

# Переключаем kubeconfig на нужный контекст
k3d kubeconfig merge "$CLUSTER_NAME" --kubeconfig-switch-context >/dev/null 2>&1 || true

# Ждём готовности API-сервера
echo "===> Ждём готовности API-сервера..."
for i in $(seq 1 24); do
  if kubectl get nodes >/dev/null 2>&1; then
    break
  fi
  echo "  попытка $i/24..."
  sleep 5
done
kubectl get nodes

# 1. Код
echo "===> [1/6] Обновляем код из git (ветка $BRANCH)"

# 2. Сборка образов
echo "===> [2/6] Собираем Docker-образы"
docker build -t "rental-auth-service:$TAG"       ./user_service
docker build -t "rental-property-service:$TAG"   ./property_service
docker build -t "rental-booking-service:$TAG"    ./booking_service
docker build -t "rental-engagement-service:$TAG" ./engagement_service

# 3. Импорт образов
echo "===> [3/6] Импортируем образы в k3d-кластер '$CLUSTER_NAME'"
k3d image import \
  "rental-auth-service:$TAG" \
  "rental-property-service:$TAG" \
  "rental-booking-service:$TAG" \
  "rental-engagement-service:$TAG" \
  -c "$CLUSTER_NAME"

# 4. Секреты и configmap
echo "===> [4/6] Секреты и configmap"
kubectl create secret generic auth-env       --from-env-file=./user_service/.env       --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic property-env   --from-env-file=./property_service/.env   --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic booking-env    --from-env-file=./booking_service/.env    --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic engagement-env --from-env-file=./engagement_service/.env --dry-run=client -o yaml | kubectl apply -f -
kubectl create configmap nginx-conf --from-file=nginx.conf=./nginx/nginx.conf --dry-run=client -o yaml | kubectl apply -f -

# 5. Применяем манифест
echo "===> [5/6] Применяем k8s-app.yaml"
kubectl apply --validate=false -f k8s-app.yaml
kubectl apply --validate=false -f k8s-monitoring.yaml

kubectl set env deployment/grafana \
  GF_SERVER_ROOT_URL="http://82.179.250.71:81/grafana/" \
  GF_SERVER_SERVE_FROM_SUB_PATH="false"
kubectl rollout restart deployment/grafana
kubectl rollout status deployment/grafana


echo "===> [5.5/6] Перезапускаем деплойменты, чтобы подхватился свежий образ"
kubectl rollout restart deployment/auth-service
kubectl rollout restart deployment/property-service
kubectl rollout restart deployment/booking-service
kubectl rollout restart deployment/engagement-service
kubectl rollout restart deployment/gateway

# 6. Ждём rollout
echo "===> [6/6] Ждём rollout"
kubectl rollout status deployment/auth-service       --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/property-service   --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/booking-service    --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/engagement-service --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/gateway            --timeout="$ROLLOUT_TIMEOUT"

echo "===> Деплой завершён (тег: $TAG)"