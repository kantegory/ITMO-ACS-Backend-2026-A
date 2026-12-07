#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
source ./kubectl.sh
ns=backend-lab7
addr=http://127.0.0.1:18087
k get nodes -o wide
k -n "$ns" get deployments,statefulsets,svc,pvc
for route in / /auth/docs/ /profile/docs/ /resume/docs/ /vacancy/docs/ /application/docs/ /reference/docs/; do
  curl -fsS --max-time 10 -o /dev/null -w "%{http_code} $route\n" "$addr$route"
done
printf 'Reference API: '
curl -fsS --max-time 10 "$addr/reference/api/industries/" | python3 -c 'import json,sys; items=json.load(sys.stdin); assert isinstance(items,list); print("JSON list, entries:", len(items))'
k -n "$ns" exec rabbitmq-0 -- rabbitmqctl -q list_queues name consumers
if [[ "${1:-}" == "--check-recovery" ]]; then
  old=$(k -n "$ns" get pods -l app=reference-service -o jsonpath='{.items[0].metadata.name}')
  k -n "$ns" delete pod "$old" --wait=true --timeout=80s
  k -n "$ns" rollout status deployment/reference-service --timeout=120s
  new=$(k -n "$ns" get pods -l app=reference-service -o jsonpath='{.items[0].metadata.name}')
  [[ "$old" != "$new" ]]
  printf 'Reference pod replaced: %s -> %s\n' "$old" "$new"
  curl -fsS --retry 5 --retry-all-errors --retry-delay 2 --max-time 6 -o /dev/null -w 'API after recovery: %{http_code}\n' "$addr/reference/api/industries/"
fi
