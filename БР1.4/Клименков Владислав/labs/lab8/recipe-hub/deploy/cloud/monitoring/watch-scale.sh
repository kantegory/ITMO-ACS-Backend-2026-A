#!/usr/bin/env bash
# Снимать состояние HPA и число подов раз в 10 секунд — доказательство
# масштабирования для отчёта ЛР8.
#
#   ./watch-scale.sh /tmp/lr8-scale.log
#
# Формат строки:
#   <utc>,hpa,<имя>,<cpu%>,<current>,<desired>
#   <utc>,pods,<деплоймент>,<число>
#   <utc>,nodes,<число>

set -euo pipefail

OUT="${1:?укажите файл лога}"
: > "$OUT"

while true; do
  ts="$(date -u +%FT%TZ)"

  kubectl -n recipehub get hpa -o json 2>/dev/null | jq -r --arg ts "$ts" '
    .items[] |
    [$ts, "hpa", .metadata.name,
     ((.status.currentMetrics[0].resource.current.averageUtilization // -1) | tostring),
     ((.status.currentReplicas // 0) | tostring),
     ((.status.desiredReplicas // 0) | tostring)] | join(",")
  ' >> "$OUT" 2>/dev/null || true

  for dep in api-gateway user-service recipe-service; do
    n="$(kubectl -n recipehub get pods -l app="$dep" --no-headers 2>/dev/null | wc -l)"
    printf '%s,pods,%s,%s\n' "$ts" "$dep" "$n" >> "$OUT"
  done

  printf '%s,nodes,%s\n' "$ts" "$(kubectl get nodes --no-headers 2>/dev/null | wc -l)" >> "$OUT"

  sleep 10
done
