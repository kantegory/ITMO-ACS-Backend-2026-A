#!/usr/bin/env bash
# Run one of the Lab 8 k6 profiles and store its summary JSON.
# Usage: BASE_URL=http://192.168.212.133 PROFILE=hpa ./run.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://192.168.212.133}"
PROFILE="${PROFILE:-smoke}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESULTS_DIR="${RESULTS_DIR:-$SCRIPT_DIR/results}"

case "$PROFILE" in
  smoke|baseline|hpa|stress) ;;
  *)
    echo "PROFILE must be one of: smoke, baseline, hpa, stress" >&2
    exit 2
    ;;
esac

if ! command -v k6 >/dev/null 2>&1; then
  echo "k6 is not installed. Install it with: brew install k6" >&2
  exit 127
fi

mkdir -p "$RESULTS_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
summary="$RESULTS_DIR/${PROFILE}-${stamp}.json"

echo "Target:  $BASE_URL"
echo "Profile: $PROFILE"
echo "Summary: $summary"
echo "Remember to keep Grafana open and capture HPA/replica state during the run."

if [[ -n "${SERVICE:-}" ]]; then
  echo "Service: $SERVICE"
  k6 run \
    --env "BASE_URL=$BASE_URL" \
    --env "PROFILE=$PROFILE" \
    --env "SERVICE=$SERVICE" \
    --summary-export="$summary" \
    "$SCRIPT_DIR/k6.js"
else
  k6 run \
    --env "BASE_URL=$BASE_URL" \
    --env "PROFILE=$PROFILE" \
    --summary-export="$summary" \
    "$SCRIPT_DIR/k6.js"
fi

echo "k6 summary saved to $summary"
