#!/usr/bin/env bash
OUT="${1:-results/resources.csv}"
NS="${NAMESPACE:-prod}"
INTERVAL="${INTERVAL:-10}"

echo "time,kind,name,v1,v2" > "$OUT"
while true; do
  TS=$(date +%H:%M:%S)
  kubectl -n "$NS" top pods --no-headers 2>/dev/null | awk -v ts="$TS" '{print ts",pod,"$1","$2","$3}' >> "$OUT"
  kubectl -n "$NS" get hpa --no-headers 2>/dev/null | awk -v ts="$TS" '{print ts",hpa,"$1","$4","$7}' >> "$OUT"
  sleep "$INTERVAL"
done
