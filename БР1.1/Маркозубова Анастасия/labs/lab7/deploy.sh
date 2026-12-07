#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
source ./kubectl.sh
services=(auth profile resume vacancy application reference)
k get namespace backend-lab7 >/dev/null 2>&1 || k create namespace backend-lab7
if ! k -n backend-lab7 get secret postgres-init-credentials >/dev/null 2>&1; then
  pg_credentials=("--from-literal=POSTGRES_PASSWORD=$(openssl rand -hex 24)")
  for svc in "${services[@]}"; do
    password=$(openssl rand -hex 24)
    pg_credentials+=("--from-literal=DB_${svc^^}_PASSWORD=$password")
    k -n backend-lab7 create secret generic "${svc}-database" --from-literal="DB_PASSWORD=$password" \
      --dry-run=client -o yaml | k apply -f -
  done
  k -n backend-lab7 create secret generic postgres-init-credentials "${pg_credentials[@]}"
fi
if ! k -n backend-lab7 get secret rabbitmq-credentials >/dev/null 2>&1; then
  rabbit_password=$(openssl rand -hex 24)
  k -n backend-lab7 create secret generic backend-shared \
    --from-literal="RABBITMQ_URL=amqp://backend:$rabbit_password@rabbitmq:5672" \
    --from-literal="JWT_SECRET_KEY=$(openssl rand -hex 32)" --dry-run=client -o yaml | k apply -f -
  k -n backend-lab7 create secret generic rabbitmq-credentials \
    --from-literal=RABBITMQ_DEFAULT_USER=backend --from-literal="RABBITMQ_DEFAULT_PASS=$rabbit_password"
fi
images=()
for svc in "${services[@]}"; do
  existing="backend-lab4-${svc}-service:latest"
  image_id=$(sudo -n docker image inspect --format '{{.Id}}' "$existing")
  image_id=${image_id#sha256:}
  tag="backend-lab4-${svc}-service:${image_id:0:16}"
  sudo -n docker image tag "$existing" "$tag"
  images+=("$tag")
done
sudo -n docker image save --platform linux/amd64 "${images[@]}" nginx:stable-bookworm postgres:16 rabbitmq:4-management \
  | sudo -n docker exec -i k3d-lab7-server-0 ctr -n k8s.io images import --platform linux/amd64 -
python3 manifests.py data | k apply -f -
k -n backend-lab7 rollout status statefulset/postgres --timeout=150s
k -n backend-lab7 rollout status statefulset/rabbitmq --timeout=180s
python3 manifests.py app "${images[@]}" | k apply -f -
for svc in "${services[@]}"; do
  k -n backend-lab7 rollout status "deployment/${svc}-service" --timeout=180s
done
k -n backend-lab7 rollout status deployment/nginx --timeout=90s
