#!/usr/bin/env bash
OUT="${1:-results/probe.csv}"
CLUSTER="${CLUSTER_URL:-http://jobsearch.localtest.me:8081/api/v1/categories}"
DIRECT="${DIRECT_URL:-http://127.0.0.1:3000/api/v1/categories}"

measure() {
  curl -s -o /dev/null -m 15 -w '%{http_code} %{time_total}' "$1" | awk '{ if ($1 == 200) printf "%d", $2 * 1000; else printf "-1" }'
}

echo "time,cluster_ms,direct_ms" > "$OUT"
while true; do
  a=$(measure "$CLUSTER")
  b=$(measure "$DIRECT")
  echo "$(date +%T),$a,$b" >> "$OUT"
  sleep 0.5
done
