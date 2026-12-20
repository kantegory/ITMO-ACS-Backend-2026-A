#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."

[[ ${REGISTRY:-} =~ ^registry\.yandexcloud\.net/[a-z0-9-]+$ ]] || exit 1
[[ ${TAG:-} =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || exit 1

build() {
    docker buildx build --platform linux/amd64 --push -t "$REGISTRY/$1:$TAG" -f "$2" "$3"
}

build api-gateway labs/lab2/api-gateway/Dockerfile .
cd labs/lab2
for service in auth-service restaurant-service booking-service notification-service; do
    build "$service" "$service/Dockerfile" .
done
build migrate ../lab7/migrate.Dockerfile .
