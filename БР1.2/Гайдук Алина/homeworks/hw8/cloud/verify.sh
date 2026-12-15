#!/usr/bin/env bash
# Readiness and authorization checks only. This job does not change the release.
set -euo pipefail

: "${KUBECONFIG:?}" "${KUBE_NAMESPACE:?}" "${HELM_RELEASE:?}" "${APP_BASE_URL:?}"
kube=(kubectl --namespace "$KUBE_NAMESPACE" --request-timeout=20s)
"${kube[@]}" auth whoami
"${kube[@]}" auth can-i patch deployments.apps
"${kube[@]}" auth can-i create configmaps

expect_denied() {
    local result
    result=$("${kube[@]}" auth can-i "$@") || [[ $? == 1 ]]
    if [[ "$result" != no ]]; then
        echo "Expected a denial for: $*" >&2
        exit 1
    fi
    echo "Denied as expected: $*"
}
expect_denied get secrets
expect_denied create rolebindings.rbac.authorization.k8s.io
expect_denied list nodes
expect_denied patch deployments.apps --namespace kube-system

helm status "$HELM_RELEASE" --namespace "$KUBE_NAMESPACE" -o json \
    | python3 -c 'import json, sys
release = json.load(sys.stdin)
print("Helm revision", release["version"], release["info"]["status"])
if release["info"]["status"] != "deployed":
    sys.exit("RecipeHub release is not deployed")'

"${kube[@]}" get deployments,statefulsets,ingress,pvc
"${kube[@]}" wait --for=condition=Available --timeout=90s \
    deployment/gateway deployment/identity-service deployment/catalog-service \
    deployment/recipe-service deployment/blog-service deployment/engagement-service
for service in postgres rabbitmq; do
    "${kube[@]}" rollout status "statefulset/$service" --timeout=90s
done
for endpoint in /healthz /api/v1/dish-types; do
    curl -fsS --connect-timeout 8 --max-time 15 --retry 3 "$APP_BASE_URL$endpoint" \
        | python3 -c 'import json,sys
data = json.load(sys.stdin)
if sys.argv[1] == "/healthz":
    ok = data.get("service") == "gateway" and data.get("status") == "ok"
else:
    ok = isinstance(data.get("data"), list) and len(data["data"]) > 0
if not ok:
    sys.exit("Unexpected Gateway response")
print(sys.argv[1], "OK")' "$endpoint"
done
