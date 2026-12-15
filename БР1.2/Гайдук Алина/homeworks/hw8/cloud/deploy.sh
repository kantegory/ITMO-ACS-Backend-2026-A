#!/usr/bin/env bash
# Upgrade only an existing release. The initial install is handled by baseline.sh.
set -euo pipefail

: "${KUBECONFIG:?}" "${KUBE_NAMESPACE:?}" "${HELM_RELEASE:?}" "${CHART_DIR:?}" "${RUNNER_TEMP:?}"
cloud=$(dirname "$0")
values="$RUNNER_TEMP/release/values.json"
mkdir -p "$(dirname "$values")"
action=$(helm status "$HELM_RELEASE" --namespace "$KUBE_NAMESPACE" -o json \
    | python3 "$cloud/release.py" prepare "$values")

case "$action" in
    upgrade)
        echo "Upgrading Helm revision $BASE_REVISION to commit $GITHUB_SHA. Built services: $SERVICES"
        helm lint --strict "$CHART_DIR" --values "$values"
        upgrade=(helm upgrade "$HELM_RELEASE" "$CHART_DIR" --namespace "$KUBE_NAMESPACE"
                 --reset-values --values "$values" --wait=legacy --timeout 5m)
        "${upgrade[@]}" --dry-run=server --hide-secret > /dev/null
        "${upgrade[@]}"
        ;;
    verify)
        echo "No application image or chart changes. Checking the current release."
        ;;
    *)
        echo "Unexpected deployment plan" >&2
        exit 1
        ;;
esac
bash "$cloud/verify.sh" "$values"
