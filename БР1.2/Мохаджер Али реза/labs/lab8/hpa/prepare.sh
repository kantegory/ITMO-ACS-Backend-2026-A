#!/usr/bin/env bash
k(){ sudo -n kubectl --request-timeout=6s "$@"; }
ip=$(k -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].status.podIP}')
export ip
l(){ k -n carpetshop-lab8 "$@"; }
set -euo pipefail
test "$(awk '/MemAvailable:/{print int($2/1024)}' /proc/meminfo)" -gt 695
curl -fsS --max-time 3 -o /dev/null http://127.0.0.1/api/v1/carpets
pod=$(k -n monitoring get pod -l app=alloy -o jsonpath='{.items[0].metadata.name}')
k -n monitoring patch pod "$pod" --subresource=resize --type=strategic -p '{"spec":{"containers":[{"name":"grafana","resources":{"limits":{"memory":"368Mi","cpu":"400m"},"requests":{"memory":"112Mi","cpu":"25m"}}}]}}'
p=/app/services/shared/src/create-data-source.ts
src=$(l exec deploy/catalog-service -- cat "$p")
[[ "$src" = *'synchronize: true'* || "$src" = *'synchronize: false'* ]]
printf '%s\n' "${src/synchronize: true/synchronize: false}" | l create configmap catalog-schema-frozen --from-file=create-data-source.ts=/dev/stdin --dry-run=client -o yaml | l apply -f -
l patch deploy catalog-service --type=strategic -p '{"spec":{"template":{"spec":{"volumes":[{"name":"schema","configMap":{"name":"catalog-schema-frozen"}}],"containers":[{"name":"catalog-service","volumeMounts":[{"name":"schema","mountPath":"/app/services/shared/src/create-data-source.ts","subPath":"create-data-source.ts","readOnly":true}]}]}}}}'
k -n monitoring exec "$pod" -c grafana -- cat /sys/fs/cgroup/memory.max

