#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.."

SCENARIO="${1:-mix}"
PROFILE="${2:-smoke}"

mkdir -p results
export RUN_ID="${SCENARIO}-${PROFILE}-$(date +%Y%m%d-%H%M%S)"
export PROFILE

COLLECTOR=""
PROBE=""
if command -v kubectl >/dev/null 2>&1; then
  scripts/collect-resources.sh "results/${RUN_ID}-resources.csv" &
  COLLECTOR=$!
fi
scripts/probe.sh "results/${RUN_ID}-probe.csv" &
PROBE=$!

k6 run "k6/${SCENARIO}.js"
CODE=$?

for pid in "$COLLECTOR" "$PROBE"; do
  if [ -n "$pid" ]; then
    kill "$pid" 2>/dev/null
  fi
done

echo "results: results/${RUN_ID}.md"
exit $CODE
