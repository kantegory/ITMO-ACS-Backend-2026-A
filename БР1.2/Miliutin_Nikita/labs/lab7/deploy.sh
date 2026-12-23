#!/usr/bin/env bash
set -euo pipefail

lab=$(cd -- "$(dirname -- "$0")" && pwd)
source_dir=$(realpath "${1:-$lab/../../cloud}")
public_ip=${2:?Укажите публичный IPv4 сервера вторым аргументом}
if ! [[ $public_ip =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  printf 'Ожидается публичный IPv4, получено: %s\n' "$public_ip" >&2
  exit 2
fi
ns=restaurant-booking
kube=(k3s kubectl)
k=("${kube[@]}" -n "$ns")

tmp=$(mktemp -d)
buildkit_pid=
cleanup() {
  if [[ -n $buildkit_pid ]]; then
    kill "$buildkit_pid" 2>/dev/null || true
    wait "$buildkit_pid" 2>/dev/null || true
  fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
umask 077

# Build from the same directory as the Compose version.
image="docker.io/library/restaurant-booking:$(date -u +%Y%m%d%H%M%S)-$(openssl rand -hex 3)"
buildkit_bin=${BUILDKIT_BIN:-/opt/br-lab7/tools/bin}
socket="unix://$tmp/buildkit.sock"
PATH="/var/lib/rancher/k3s/data/current/bin:$PATH" \
  "$buildkit_bin/buildkitd" --addr "$socket" --root "$tmp/buildkit" \
  --containerd-worker=false --oci-worker-net=host \
  --oci-worker-binary=/var/lib/rancher/k3s/data/current/bin/runc > "$tmp/buildkit.log" 2>&1 &
buildkit_pid=$!
for _ in {1..20}; do
  if "$buildkit_bin/buildctl" --addr "$socket" debug workers >/dev/null 2>&1; then break; fi
  if ! kill -0 "$buildkit_pid" 2>/dev/null; then cat "$tmp/buildkit.log" >&2; exit 1; fi
  sleep 1
done
"$buildkit_bin/buildctl" --addr "$socket" build --frontend dockerfile.v0 \
  --local "context=$source_dir" --local "dockerfile=$source_dir" \
  --output "type=docker,name=$image,dest=$tmp/app.tar"
k3s ctr images import "$tmp/app.tar"
rm -- "$tmp/app.tar"

"${kube[@]}" apply -f "$lab/k8s/namespace.yaml"
"${k[@]}" apply -f "$lab/k8s/config.yaml"
"${k[@]}" create configmap postgres-init \
  --from-file="$source_dir/db/01-schema.sql" --from-file="$source_dir/db/02-seed.sql" \
  --dry-run=client -o yaml | "${k[@]}" apply -f -

# Reuse credentials when redeploying so the databases keep their existing passwords.
if [[ -z $("${k[@]}" get secret postgres-credentials --ignore-not-found -o name) ]]; then
  printf 'PGPASSWORD=%s\n' "$(openssl rand -hex 24)" > "$tmp/postgres.env"
  "${k[@]}" create secret generic postgres-credentials --from-env-file="$tmp/postgres.env"
fi
if [[ -z $("${k[@]}" get secret rabbitmq-credentials --ignore-not-found -o name) ]]; then
  password=$(openssl rand -hex 24)
  printf 'password=%s\nurl=amqp://restaurant:%s@rabbitmq:5672\n' \
    "$password" "$password" > "$tmp/rabbitmq.env"
  "${k[@]}" create secret generic rabbitmq-credentials --from-env-file="$tmp/rabbitmq.env"
fi

"${k[@]}" apply -f "$lab/k8s/postgres.yaml" -f "$lab/k8s/rabbitmq.yaml"
for resource in postgres rabbitmq; do
  "${k[@]}" rollout status "statefulset/$resource" --timeout=300s
done
# Ensure the durable queue is bound before accepting new reservations.
for name in auth restaurants tables notifications reservations gateway; do
  sed "s|image: restaurant-booking:local|image: $image|" "$lab/k8s/$name.yaml" |
    "${k[@]}" apply -f -
  "${k[@]}" rollout status "deployment/$name" --timeout=150s
done

"${kube[@]}" -n kube-system rollout status deployment/traefik --timeout=300s
sed "s/PUBLIC_IPV4/$public_ip/g" "$lab/k8s/ingress.yaml" | "${k[@]}" apply -f -
