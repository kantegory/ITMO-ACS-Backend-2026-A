#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

for tool in colima docker kubectl openssl; do
  if ! command -v "$tool" >/dev/null; then
    printf 'Missing command: %s\n' "$tool" >&2
    exit 1
  fi
done

profile=itmo-lab7
context=colima-$profile
image=jobsearch-api:lab7

k() { kubectl --context "$context" "$@"; }

colima start "$profile" --runtime docker --vm-type vz --cpu 4 --memory 6 --disk 35 \
  --kubernetes --k3s-arg=--disable=servicelb --activate=false
k wait node --all --for=condition=Ready --timeout=180s

if ! docker --context "$context" image inspect "$image" >/dev/null 2>&1; then
  docker --context "$context" build --tag "$image" ../lab1
fi

./create-secret.sh --context "$context"
grafana_secret=$(k -n jobsearch get secret grafana-secrets --ignore-not-found -o name)
if [[ -z "$grafana_secret" ]]; then
  { printf 'ADMIN_PASSWORD='; openssl rand -hex 24; } |
    k -n jobsearch create secret generic grafana-secrets --from-env-file=/dev/stdin
fi

k apply -k manifests
k apply -k monitoring
k -n kube-system wait --for=create deployment/traefik --timeout=180s
k -n kube-system rollout status deployment/traefik --timeout=180s
k -n jobsearch rollout status statefulset/postgres --timeout=180s
for deployment in jobsearch-api prometheus blackbox loki alloy grafana; do
  k -n jobsearch rollout status "deployment/$deployment" --timeout=180s
done

printf '\nSwagger: http://127.0.0.1:18080/docs/\n'
printf '  kubectl --context %s -n kube-system port-forward svc/traefik 18080:80\n' "$context"
printf 'Grafana: http://127.0.0.1:13000/\n'
printf '  kubectl --context %s -n jobsearch port-forward svc/grafana 13000:3000\n' "$context"
