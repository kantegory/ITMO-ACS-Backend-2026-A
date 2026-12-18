#!/usr/bin/env bash
# Capture HPA, pods and `kubectl top` while a k6 load profile is running.
# Usage:
#   KUBECTL="sudo k3s kubectl" ./scripts/collect-state.sh 0 5        # one snapshot
#   KUBECTL="sudo k3s kubectl" ./scripts/collect-state.sh 480 5      # sample for 8 min every 5s
# The log is written to load-testing/results/hpa-state-<timestamp>.log and
# printed to stdout.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DURATION="${1:-0}"
INTERVAL="${2:-5}"
RESULTS_DIR="${RESULTS_DIR:-$LAB_DIR/load-testing/results}"

if [[ -n "${KUBECTL:-}" ]]; then
  read -r -a KUBECTL_CMD <<< "$KUBECTL"
else
  KUBECTL_CMD=(kubectl)
fi

k() {
  "${KUBECTL_CMD[@]}" "$@"
}

mkdir -p "$RESULTS_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
out="$RESULTS_DIR/hpa-state-${stamp}.log"

echo "Writing state snapshots to $out"
echo "Duration=${DURATION}s Interval=${INTERVAL}s"

start_ts=$(date +%s)
while true; do
  {
    echo "=== $(date -u +%FT%TZ) ==="
    k -n fitness get hpa
    k -n fitness get pods -o wide
    k -n fitness top pods || true
  } | tee -a "$out"

  if (( DURATION <= 0 )); then
    break
  fi
  now_ts=$(date +%s)
  if (( now_ts - start_ts >= DURATION )); then
    break
  fi
  sleep "$INTERVAL"
done

{
  echo "=== Final describe hpa ==="
  for service in auth user workout userworkouts progress blog; do
    echo "--- HPA $service ---"
    k -n fitness describe hpa "$service" || true
  done
} | tee -a "$out"

echo "Snapshot saved to $out"
