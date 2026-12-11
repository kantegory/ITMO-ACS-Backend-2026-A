#!/usr/bin/env bash
# Run from the lab directory on macOS with Docker Desktop, k3d and kubectl.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p .local
cluster=itmo-lr7
export KUBECONFIG="$PWD/.local/kubeconfig"
if ! docker inspect "k3d-$cluster-server-0" >/dev/null 2>&1; then
  k3d cluster create "$cluster" --image rancher/k3s:v1.35.5-k3s1 \
    --api-port 127.0.0.1:0 --port '127.0.0.1:18443:443@loadbalancer' \
    --kubeconfig-update-default=false --kubeconfig-switch-context=false --wait
elif [[ "$(docker inspect -f '{{.State.Running}}' "k3d-$cluster-server-0")" == false ]]; then
  k3d cluster start "$cluster"
fi
k3d kubeconfig get "$cluster" > "$KUBECONFIG"
kubectl wait --for=condition=Ready nodes --all --timeout=180s
platform=linux/$(kubectl get nodes -o 'jsonpath={.items[0].status.nodeInfo.architecture}')
images=()
for app in api-gateway auth-service recipe-service interaction-service; do
  tag="itmo/$app:747c0c3"
  docker build --platform "$platform" --tag "$tag" -f "app/docker/$app.Dockerfile" app
  images+=("$tag")
done
for tag in postgres:16 rabbitmq:3.13-management; do
  docker image inspect "$tag" >/dev/null 2>&1 || docker pull --platform "$platform" "$tag"
  images+=("$tag")
done
docker save --platform "$platform" "${images[@]}" | \
  docker exec -i "k3d-$cluster-server-0" ctr -n k8s.io images import --platform "$platform" -
./init-local.sh
kubectl wait --for=create crd/middlewares.traefik.io --timeout=240s
kubectl apply -n recipes -f k8s/config.yaml -f k8s/services.yaml -f k8s/storage.yaml
for app in auth-db recipe-db interaction-db rabbitmq; do
  kubectl -n recipes rollout status "statefulset/$app" --timeout=300s
done
kubectl apply -k k8s
for app in auth-service recipe-service interaction-service api-gateway; do
  kubectl -n recipes rollout status "deploy/$app" --timeout=300s
done
kubectl -n kube-system rollout status deploy/traefik --timeout=180s
curl --noproxy '*' --cacert .local/tls.crt --retry 8 --retry-all-errors --fail --silent --show-error https://localhost:18443/health
