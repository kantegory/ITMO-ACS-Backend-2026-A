#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

[[ ${REGISTRY:-} =~ ^registry\.yandexcloud\.net/[a-z0-9-]+$ ]] || { echo "Проверьте REGISTRY" >&2; exit 1; }
[[ ${TAG:-} =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || { echo "Проверьте TAG" >&2; exit 1; }
[[ $# == 0 || ($# == 1 && ($1 == --render || $1 == --render-app)) ]] || exit 2

images() {
  sed -e "s|registry\.invalid/booking/|$REGISTRY/|g" -e "s|:release$|:$TAG|"
}

if [[ ${1:-} == --render-app ]]; then
  kubectl kustomize k8s | images
  exit 0
fi

for db in auth restaurant booking; do
  manifest=$(sed "s/DATABASE/$db/g" migrate.yaml | images)
  if [[ ${1:-} == --render ]]; then
    printf '%s\n' "$manifest" ---
  else
    job=$(kubectl -n booking create -f - -o name <<< "$manifest")
    kubectl -n booking wait --for=condition=complete --timeout=180s "$job"
  fi
done

if [[ ${1:-} == --render ]]; then
  kubectl kustomize k8s | images
else
  kubectl kustomize k8s | images | kubectl -n booking apply -f -
  for app in auth-service restaurant-service booking-service notification-service api-gateway; do
    kubectl -n booking rollout status "deployment/$app" --timeout=180s
  done
fi
