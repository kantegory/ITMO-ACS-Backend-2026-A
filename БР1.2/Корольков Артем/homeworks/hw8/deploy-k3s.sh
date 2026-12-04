#!/usr/bin/env bash
set -euo pipefail

if [[ ! ${SSH_ORIGINAL_COMMAND:-} =~ ^deploy[[:blank:]]([0-9a-f]{40})$ ]]; then
  echo 'Разрешена только команда deploy <SHA>' >&2
  exit 64
fi
revision=${BASH_REMATCH[1]}

exec 9>/run/lock/restaurant-hw8.lock
flock -w 120 9

k=(/usr/local/bin/k3s kubectl -n restaurant --as=system:serviceaccount:restaurant:hw8-deployer)
services=(auth-service restaurant-service reservation-service api-gateway)
backup=$(mktemp -d)
changed=()

finish() {
  local result=$?
  trap - EXIT
  if (( result != 0 )); then
    for service in "${changed[@]}"; do
      echo "Восстанавливаю предыдущую версию $service"
      if ! "${k[@]}" patch deployment "$service" --type=json --patch-file "$backup/$service.json" ||
         ! "${k[@]}" rollout status "deployment/$service" --timeout=180s; then
        echo "Не удалось восстановить $service" >&2
      fi
    done
  fi
  rm -rf -- "$backup"
  exit "$result"
}
trap finish EXIT

for service in "${services[@]}"; do
  image="ghcr.io/artemkorolkov/restaurant-hw8-$service:$revision"
  "${k[@]}" get deployment "$service" -o json | python3 -c '
import json, sys
template = json.load(sys.stdin)["spec"]["template"]
json.dump([{"op": "replace", "path": "/spec/template", "value": template}], sys.stdout)
' > "$backup/$service.json"

  patch=$(printf '{"spec":{"template":{"spec":{"imagePullSecrets":[{"name":"ghcr-auth"}],"containers":[{"name":"%s","image":"%s","imagePullPolicy":"IfNotPresent"}]}}}}' "$service" "$image")
  "${k[@]}" patch deployment "$service" --type=strategic --patch "$patch"
  changed+=("$service")
  "${k[@]}" rollout status "deployment/$service" --timeout=240s
done

nginx_ip=$("${k[@]}" get service nginx -o jsonpath='{.spec.clusterIP}')
for endpoint in health restaurants; do
  curl -fsS --retry 3 --max-time 10 "http://$nginx_ip/$endpoint" -o /dev/null
  echo "GET /$endpoint — OK"
done
echo "Deployed $revision"