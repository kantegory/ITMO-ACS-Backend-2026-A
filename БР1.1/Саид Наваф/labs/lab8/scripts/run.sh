#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."

SCENARIO="${1:-mix}"
PROFILE="${2:-smoke}"
TESTID="${3:-${SCENARIO}-${PROFILE}}"
PROM_URL="${PROM_URL:-http://localhost:9090}"

mkdir -p results
export RUN_ID="${TESTID}-$(date +%Y%m%d-%H%M%S)"
export PROFILE
export TESTID

PIDS=()
if command -v kubectl >/dev/null 2>&1 && ! curl -s -o /dev/null -m 2 "${PROM_URL}/-/ready"; then
  kubectl -n monitoring port-forward svc/prometheus 9090:9090 >/dev/null 2>&1 &
  PIDS+=($!)
  sleep 3
fi

scripts/probe.sh "results/${RUN_ID}-probe.csv" &
PIDS+=($!)
if command -v kubectl >/dev/null 2>&1; then
  scripts/collect-resources.sh "results/${RUN_ID}-resources.csv" &
  PIDS+=($!)
fi

START=$(date +%s)
K6_PROMETHEUS_RW_SERVER_URL="${PROM_URL}/api/v1/write" \
K6_PROMETHEUS_RW_TREND_STATS="p(95),p(99),avg,max" \
K6_PROMETHEUS_RW_PUSH_INTERVAL="5s" \
K6_PROMETHEUS_RW_STALE_MARKERS="true" \
k6 run -o experimental-prometheus-rw "k6/${SCENARIO}.js"
CODE=$?
END=$(date +%s)

for pid in "${PIDS[@]}"; do
  kill "$pid" 2>/dev/null
done

echo "testid=${TESTID} start=${START} end=${END} duration=$((END - START))s" | tee -a results/runs.log
echo "results: results/${RUN_ID}.md"
exit $CODE
