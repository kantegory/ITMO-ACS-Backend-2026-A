#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1
k(){ sudo -n kubectl --request-timeout=6s "$@"; }
ip=$(k -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip
l(){ k -n carpetshop-lab8 "$@"; }
set -euo pipefail
l rollout status deploy/catalog-service --timeout=180s
l exec deploy/catalog-service -- grep 'synchronize: false' services/shared/src/create-data-source.ts
free -m
test "$(awk '/MemAvailable:/{print int($2/1024)}' /proc/meminfo)" -gt 695
for attempt in {1..12}; do if l top pods|grep catalog; then break; fi; sleep 5; done
l top pods | grep catalog
curl --max-time 4 -fsS http://$(l get svc api-gateway -o jsonpath='{.spec.clusterIP}')/api/v1/carpets | python3 -c "import json,sys; d=json.load(sys.stdin);assert d['total']==20 and d['items'][0]['title'].startswith('Lab8-');print('Lab8 OK')"
curl -fsS -o /dev/null -w 'Shop %{http_code}\n' http://127.0.0.1/api/v1/carpets
hpa=$(cat catalog.json)
echo "$hpa"|l apply --dry-run=server -f -
l patch quota budget --type=merge --patch-file quota.patch.json
echo "$hpa"|l apply -f -
l get quota,hpa
