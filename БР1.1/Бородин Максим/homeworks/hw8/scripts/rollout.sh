#!/usr/bin/env bash
set -euo pipefail

root="$HOME/booking-releases"
mkdir -p "$root"
exec 9>"$root/deploy.lock"
flock -n 9 || exit 1

# В ЛР7 ресурсы приложения создаются через kubectl apply.
kubectl -n booking get deployments,services,ingresses,networkpolicies,configmaps,poddisruptionbudgets \
    -l app.kubernetes.io/part-of=booking -o json | python3 -c '
import json, sys
items = []
for obj in json.load(sys.stdin)["items"]:
    config = obj["metadata"]["annotations"]["kubectl.kubernetes.io/last-applied-configuration"]
    items.append(json.loads(config))
if sum(obj["kind"] == "Deployment" for obj in items) != 5:
    sys.exit("Сначала разверните ЛР7")
json.dump({"apiVersion": "v1", "kind": "List", "items": items}, sys.stdout)
' > previous.json

bash deploy.sh --render-app | kubectl -n booking apply --dry-run=server -f - >/dev/null
mv previous.json "$root/previous.json"

verify() {
    local service image
    for service in auth-service restaurant-service booking-service notification-service api-gateway; do
        image=$(kubectl -n booking get deployment "$service" -o jsonpath='{.spec.template.spec.containers[0].image}') || return 1
        [[ "$image" == "$REGISTRY/$service:$TAG" ]] || return 1
    done
    curl --retry 5 --retry-delay 3 --retry-all-errors --max-time 10 -fsS "${PUBLIC_URL%/}/restaurants" >/dev/null
}

if bash deploy.sh && verify; then
    printf '%s\n' "$TAG" > "$root/current.sha"
    echo "Деплой завершён: $TAG"
else
    echo "Ошибка деплоя, возвращаю предыдущую версию"
    kubectl -n booking apply -f "$root/previous.json"
    kubectl -n booking rollout status deployment -l app.kubernetes.io/part-of=booking --timeout=180s
    exit 1
fi
