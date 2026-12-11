#!/bin/bash
set -euo pipefail

REPO_DIR="/opt/yriy_project/ITMO-ACS-Backend-2026-A/BP1.2/Михайлов_Юрий/labs/lab7"
CLUSTER_NAME="rental"
BRANCH="lab7"
TAG="${1:-latest}"
ROLLOUT_TIMEOUT="600s"            # 10 минут на каждый deployment

cd "$REPO_DIR"

echo "===> [1/5] Обновляем код из git (ветка $BRANCH)"
git fetch origin "$BRANCH"
git reset --hard "origin/$BRANCH"

echo "===> [2/5] Собираем Docker-образы (тег: $TAG)"
docker build -t "auth-service:$TAG"       ./user_service
docker build -t "property-service:$TAG"   ./property_service
docker build -t "booking-service:$TAG"    ./booking_service
docker build -t "engagement-service:$TAG" ./engagement_service
docker build -t "gateway:$TAG"            ./nginx

echo "===> [3/5] Импортируем образы в k3d-кластер '$CLUSTER_NAME'"
k3d image import \
  "auth-service:$TAG" \
  "property-service:$TAG" \
  "booking-service:$TAG" \
  "engagement-service:$TAG" \
  "gateway:$TAG" \
  -c "$CLUSTER_NAME"

echo "===> [4/5] Обновляем теги в манифестах и применяем"
# Подставляем актуальный тег в манифест
sed -i -E "s|image: *auth-service:.*|image: auth-service:$TAG|g"       k8s-app.yaml
sed -i -E "s|image: *property-service:.*|image: property-service:$TAG|g" k8s-app.yaml
sed -i -E "s|image: *booking-service:.*|image: booking-service:$TAG|g"  k8s-app.yaml
sed -i -E "s|image: *engagement-service:.*|image: engagement-service:$TAG|g" k8s-app.yaml
sed -i -E "s|image: *gateway:.*|image: gateway:$TAG|g"                  k8s-app.yaml

kubectl apply -f k8s-app.yaml

echo "===> [5/5] Ждём завершения rollout (таймаут $ROLLOUT_TIMEOUT на каждый)"
kubectl rollout status deployment/auth-service       --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/property-service   --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/booking-service    --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/engagement-service --timeout="$ROLLOUT_TIMEOUT"
kubectl rollout status deployment/gateway            --timeout="$ROLLOUT_TIMEOUT"

echo "===> Деплой завершён успешно (тег: $TAG)"