#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${BASE_URL:?Укажите адрес тестового Ingress}"
phase=${1:-}
profile=${2:-}
[[ $phase == before || $phase == after ]] || exit 2
[[ $profile == smoke || $profile == load || $profile == stress ]] || exit 2
restaurant=${RESTAURANT_ID:-70000000-0000-4000-8000-000000000008}
out="results/$phase-$profile-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$out"
kubectl -n booking get deployments -o wide > "$out/deployments.txt"
kubectl -n booking top pods > "$out/top.txt"
if [[ $phase == after ]]; then
  kubectl -n booking get -f hpa.yaml
fi

sample() {
  while true; do
    date -u +%FT%TZ
    kubectl -n booking get hpa
    kubectl -n booking get pods
    kubectl -n booking top pods
    sleep 15
  done
}
sample > "$out/resources.txt" 2>&1 &
watcher=$!
trap 'kill "$watcher" 2>/dev/null || true' EXIT

date -u +%FT%TZ > "$out/interval.txt"
status=0
k6 run --no-usage-report --summary-export "$out/summary.json" \
  -e PROFILE="$profile" -e BASE_URL="$BASE_URL" -e RESTAURANT_ID="$restaurant" \
  ../../homeworks/hw10/booking.js 2>&1 | tee "$out/k6.txt" || status=$?
date -u +%FT%TZ >> "$out/interval.txt"
echo "$status" > "$out/status.txt"
if [[ $phase == after && $profile != smoke && -s $out/summary.json ]]; then
  # Захватываем также окно стабилизации HPA после остановки нагрузки.
  sleep 240
  kubectl -n booking describe hpa > "$out/hpa.txt"
fi
kubectl -n booking get events --sort-by=.lastTimestamp > "$out/events.txt"
echo "Результаты в $out"
exit "$status"
