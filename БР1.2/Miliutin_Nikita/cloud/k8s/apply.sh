#!/usr/bin/env bash
set -euo pipefail

dir=${1:-$(cd -- "$(dirname -- "$0")" && pwd)}
namespace=${2:-restaurant-booking}
kube=(/usr/local/bin/k3s kubectl)
app=("${kube[@]}" -n "$namespace")

while read -r deployment cpu_request ram_request cpu_limit ram_limit extra; do
  [[ -z $deployment || $deployment == \#* ]] && continue
  [[ -z $extra && -n $ram_limit ]]
  "${app[@]}" set resources "deployment/$deployment" -c "$deployment" \
    --requests="cpu=$cpu_request,memory=$ram_request" --limits="cpu=$cpu_limit,memory=$ram_limit"
  "${app[@]}" rollout status "deployment/$deployment" --timeout=150s
done < "$dir/resources.tsv"

if [[ $namespace == restaurant-booking ]]; then
  "${kube[@]}" apply -f "$dir/gateway-hpa.yaml"
  if ! "${kube[@]}" get namespace booking-monitoring >/dev/null 2>&1; then
    "${kube[@]}" create namespace booking-monitoring
  fi
  if ! "${kube[@]}" -n booking-monitoring get secret grafana-admin >/dev/null 2>&1; then
    openssl rand -hex 24 | tr -d '\n' |
      "${kube[@]}" -n booking-monitoring create secret generic grafana-admin --from-file=password=/dev/stdin
  fi
  "${kube[@]}" apply -k "$dir/monitoring"
  for deployment in prometheus grafana; do
    "${kube[@]}" -n booking-monitoring rollout status "deployment/$deployment" --timeout=150s
  done
fi
