#!/usr/bin/env bash
set -euo pipefail
dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
: "${IMAGE_TAG:?Set IMAGE_TAG to the full commit SHA published to GHCR}"
: "${KUBE_CONTEXT:?Set KUBE_CONTEXT to the intended cluster context}"
namespace=${NAMESPACE:-restaurant}
extra_args=()
if [[ -n ${IMAGE_PULL_SECRET:-} ]]; then
  extra_args+=(--set-string "imagePullSecrets[0].name=$IMAGE_PULL_SECRET")
fi
kubectl config use-context "$KUBE_CONTEXT" >/dev/null
kubectl -n "$namespace" get secret restaurant-secrets >/dev/null
# Bootstrap with --set autoscaling.enabled=false if HPA/metrics are not installed yet.
helm upgrade --install restaurant "$dir/chart" --namespace "$namespace" \
  --set-string "image.tag=$IMAGE_TAG" --atomic --wait --timeout 15m "${extra_args[@]}" "$@"
for app in api-gateway identity-service restaurant-service availability-service booking-service feedback-service; do
  kubectl -n "$namespace" rollout status "deployment/$app" --timeout=180s
done
