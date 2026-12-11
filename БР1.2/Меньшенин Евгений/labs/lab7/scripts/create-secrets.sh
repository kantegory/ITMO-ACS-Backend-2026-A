#!/usr/bin/env bash
set -euo pipefail
namespace=${NAMESPACE:-restaurant}
kubectl get namespace "$namespace" >/dev/null 2>&1 || kubectl create namespace "$namespace"
# Credentials are created once; repeated deployments must not rotate live DB passwords.
if kubectl -n "$namespace" get secret restaurant-secrets >/dev/null 2>&1; then
  echo 'restaurant-secrets already exists; keeping current credentials.'
  exit 0
fi
umask 077
secret_file=$(mktemp)
trap 'rm -f "$secret_file"' EXIT
for key in JWT_SECRET SERVICE_TOKEN auth_password restaurant_password availability_password booking_password feedback_password; do
  printf '%s=%s\n' "$key" "$(openssl rand -hex 32)" >> "$secret_file"
done
kubectl -n "$namespace" create secret generic restaurant-secrets --from-env-file="$secret_file"
