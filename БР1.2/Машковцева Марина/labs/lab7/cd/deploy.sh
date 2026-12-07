#!/usr/bin/env bash
set -euo pipefail

REPO="Marinchanka/ITMO-ACS-Backend-2026-A"
REGISTRY="ghcr.io/marinchanka"
NAMESPACE="recipe-api"
STATE_DIR="/var/lib/recipe-cd"
STATE_FILE="$STATE_DIR/deployed-sha"

mkdir -p "$STATE_DIR"

kubectl() {
    /usr/local/bin/k3s kubectl -n "$NAMESPACE" "$@"
}

SHA=$(curl -fsS --max-time 30 \
    "https://api.github.com/repos/$REPO/actions/workflows/lab8-cicd.yml/runs?branch=feature%2Flab7&event=push&status=success&per_page=1" \
    | jq -r '.workflow_runs[0].head_sha // empty')

if [[ ! "$SHA" =~ ^[0-9a-f]{40}$ ]]; then
    echo "No successful build found"
    exit 1
fi

if [[ -f "$STATE_FILE" ]] && [[ "$(cat "$STATE_FILE")" == "$SHA" ]]; then
    echo "Version $SHA is already deployed"
    exit 0
fi

echo "Deploying version: $SHA"

declare -A images=(
    [gateway]="gateway"
    [user-service]="user"
    [recipe-service]="recipe"
    [social-service]="social"
)

# Download all images before updating deployments.
for app in gateway user-service recipe-service social-service; do
    /usr/local/bin/k3s crictl pull \
        "$REGISTRY/recipe-k8s-${images[$app]}:$SHA"
done

for app in gateway user-service recipe-service social-service; do
    kubectl set image "deployment/$app" \
        "$app=$REGISTRY/recipe-k8s-${images[$app]}:$SHA"
done

for app in gateway user-service recipe-service social-service; do
    kubectl rollout status "deployment/$app" --timeout=180s
done

curl -fsS --retry 5 --retry-delay 2 --max-time 10 \
    http://127.0.0.1/health
echo

curl -fsS --max-time 10 \
    http://127.0.0.1/api/recipes > /dev/null

printf '%s\n' "$SHA" > "$STATE_FILE"

echo "Deployment completed successfully: $SHA"
