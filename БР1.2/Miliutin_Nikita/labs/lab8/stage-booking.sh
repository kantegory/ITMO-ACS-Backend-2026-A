#!/usr/bin/env bash
set -euo pipefail

manifests=${1:?Укажите папку labs/lab7/k8s}
sql=${2:?Укажите папку cloud/db}
namespace=restaurant-booking-lab8-test
kubectl=(k3s kubectl)
stage=("${kubectl[@]}" -n "$namespace")
production=("${kubectl[@]}" -n restaurant-booking)

# Refuse to overwrite an existing test environment or its data.
"${kubectl[@]}" create namespace "$namespace"
cleanup() { "${kubectl[@]}" delete namespace "$namespace" --wait=false; }
trap cleanup ERR

"${stage[@]}" create configmap postgres-init --from-file="$sql/01-schema.sql" --from-file="$sql/02-seed.sql"
"${stage[@]}" create secret generic postgres-credentials --from-literal=PGPASSWORD="$(openssl rand -hex 24)"
password=$(openssl rand -hex 24)
"${stage[@]}" create secret generic rabbitmq-credentials \
  --from-literal=password="$password" --from-literal=url="amqp://restaurant:$password@rabbitmq:5672"

for name in config postgres rabbitmq auth restaurants tables notifications reservations gateway; do
  image=$("${production[@]}" get "deployment/$name" --ignore-not-found -o jsonpath='{.spec.template.spec.containers[0].image}')
  sed -e "s/^  namespace: restaurant-booking$/  namespace: $namespace/" \
      -e "s|image: restaurant-booking:local|image: $image|" "$manifests/$name.yaml" | "${stage[@]}" apply -f -
done

for name in postgres rabbitmq; do
  "${stage[@]}" rollout status "statefulset/$name" --timeout=150s
done
for name in auth restaurants tables notifications reservations gateway; do
  "${stage[@]}" rollout status "deployment/$name" --timeout=120s
done
