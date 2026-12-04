#!/usr/bin/env bash
set -euo pipefail

if [[ ! -f package-lock.json || ! -d services ]]; then
  echo 'Запусти этот скрипт из папки labs/lab3.' >&2
  exit 1
fi

services=(api-gateway auth-service restaurant-service reservation-service)
images=()
for service in "${services[@]}"; do
  image="localhost/restaurant-lab7/$service:v1"
  docker buildx build --platform "${LAB7_PLATFORM:-linux/amd64}" --load \
    -t "$image" -f "services/$service/Dockerfile" .
  images+=("$image")
done
docker save "${images[@]}" | gzip > ../lab7/restaurant-lab7-images.tar.gz