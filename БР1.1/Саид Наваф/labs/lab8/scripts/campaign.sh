#!/usr/bin/env bash
cd "$(dirname "$0")/.."
LABEL="${1:?usage: campaign.sh <label> [profiles]}"
shift
PROFILES="${*:-stress spike}"
mkdir -p results
OUT="results/${LABEL}-grafana.txt"
: > "$OUT"

wait_min() {
  while true; do
    cur=$(kubectl -n prod get hpa job-search-api -o jsonpath='{.status.currentReplicas}')
    min=$(kubectl -n prod get hpa job-search-api -o jsonpath='{.spec.minReplicas}')
    [ "$cur" = "$min" ] && break
    sleep 15
  done
  sleep 60
}

for p in $PROFILES; do
  echo "waiting for min replicas $(date +%T)"
  wait_min
  echo "start ${LABEL}-${p} $(date +%T)"
  scripts/run.sh mix "$p" "${LABEL}-${p}" > "results/console-${LABEL}-${p}.txt" 2>&1
  line=$(grep "testid=${LABEL}-${p} " results/runs.log | tail -1)
  s=$(echo "$line" | sed 's/.*start=\([0-9]*\).*/\1/')
  e=$(echo "$line" | sed 's/.*end=\([0-9]*\).*/\1/')
  echo "${LABEL}-${p}: http://grafana.localtest.me:8081/d/lab8-load?orgId=1&from=$((s * 1000 - 60000))&to=$((e * 1000 + 120000))&kiosk" >> "$OUT"
  echo "done ${LABEL}-${p} $(date +%T)"
done
cat "$OUT"
