#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
k(){ sudo -n kubectl --request-timeout=6s "$@"; }
ip=$(k -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip

export MODE=${1:?profile}
[[ "$MODE" = smoke || "$MODE" = baseline ]]
if [[ "$MODE" = baseline ]]; then test -f smoke.ok; fi
test ! -e "$MODE.log"
lab(){ k -n carpetshop-lab8 "$@"; }
test -z "$(lab get hpa -o name)"
test "$(lab get pods --no-headers | grep -c '1/1 *Running')" = 8
export LAB_IP=$(lab get svc api-gateway -o jsonpath='{.spec.clusterIP}')
export K6_PROMETHEUS_RW_SERVER_URL="http://$ip:9090/api/v1/write" K6_PROMETHEUS_RW_PUSH_INTERVAL=2s K6_PROMETHEUS_RW_TREND_STATS='p(95),p(99),avg'
export GOMAXPROCS=1 GOMEMLIMIT=70MiB
unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy ALL_PROXY all_proxy
guard(){
 local mem status
 mem=$(awk '/MemAvailable:/{print int($2/1024)}' /proc/meminfo)
 status=$(curl -sS --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1/api/v1/carpets) || return 1
 echo "$(date +%s) $mem $status" >> "$MODE.guard"
 [[ $status = 200 && $mem -gt 550 ]]
}
guard
date +%s > "$MODE.start"
nice -n 15 ./k6 run -q --no-usage-report --address '' --tag trial=fixed --tag profile="$MODE" --out experimental-prometheus-rw --summary-export "$MODE.json" shop.js > "$MODE.log" 2>&1 &
pid=$!
while kill -0 "$pid" 2>/dev/null; do
 sleep 3
 if ! guard; then kill -INT "$pid" || true; wait "$pid" || true; exit 2; fi
done
wait "$pid"
date +%s > "$MODE.ok"
echo "$MODE OK"
