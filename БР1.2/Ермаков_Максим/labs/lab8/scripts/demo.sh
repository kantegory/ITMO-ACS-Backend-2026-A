#!/usr/bin/env bash
set -euo pipefail

lab=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
k6_bin=${K6_BIN:-k6}
phase="demo-$(date -u +%H%M%S)"

export BASE_URL='https://31-76-75-202.sslip.io'
export RESTAURANT_ID='313442ed-c521-434b-bd05-66d10b4f740a'
export RESTAURANT_CITY='HW10 Load Test 20261212-161617'
export PROFILE=stress
export K6_PROMETHEUS_RW_SERVER_URL='http://127.0.0.1:19090/api/v1/write'
export K6_FEATURES='native-histograms'
export K6_PROMETHEUS_RW_STALE_MARKERS=true

if ! command -v "$k6_bin" >/dev/null; then
  printf '%s\n' 'Укажи путь к k6 через K6_BIN или установи k6 в PATH.' >&2
  exit 1
fi

if ! curl -fsS --max-time 4 http://127.0.0.1:19090/-/ready >/dev/null; then
  printf '%s\n' 'Сначала открой туннель к Prometheus на локальном порту 19090.' >&2
  exit 1
fi

printf 'Grafana: выбери прогон %s\n' "$phase"
"$k6_bin" run --summary-mode=full --tag "phase=$phase" --tag "run_id=$phase" --tag profile=stress \
  --out experimental-prometheus-rw "$lab/../../homeworks/hw10/load-test.js"
