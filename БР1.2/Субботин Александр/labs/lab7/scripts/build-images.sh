#!/usr/bin/env bash
# Сборка образов сервисов из исходников ЛР4/ЛР6 и загрузка в ноды kind.
#   TAG=lab7 ./scripts/build-images.sh
#   APP_VERSION=sha-abc1234 BUILD_V2=0 — версия сборки в /health и без образа v2 (так в CI, ДЗ8)
set -euo pipefail
cd "$(dirname "$0")/.."
APP_SRC="../../../../БР1.1/Субботин Александр/labs/lab4-5"
TAG=${TAG:-lab7}
CLUSTER=${CLUSTER:-rental}
APP_VERSION=${APP_VERSION:-$TAG}
BUILD_V2=${BUILD_V2:-1}
for s in user-service property-service booking-service chat-service api-gateway; do
  docker build -q --build-arg APP_VERSION="$APP_VERSION" -t "rental/$s:$TAG" "$APP_SRC/$s" >/dev/null
  echo "built rental/$s:$TAG"
done
# вторая версия gateway для демонстрации выкатки и отката (scripts/checks.sh rollout):
# тот же код, другая версия сборки — видна в ответе /health
extra=()
if [[ "$BUILD_V2" == 1 ]]; then
  docker build -q --build-arg APP_VERSION=v2 -t rental/api-gateway:v2 "$APP_SRC/api-gateway" >/dev/null
  echo "built rental/api-gateway:v2"
  extra=(rental/api-gateway:v2)
fi
kind load docker-image --name "$CLUSTER" ${extra[@]+"${extra[@]}"} \
  $(for s in user-service property-service booking-service chat-service api-gateway; do echo "rental/$s:$TAG"; done)
