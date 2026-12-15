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
                 --reset-values --values "$values" --history-max 20 --wait=legacy --timeout 5m)
        "${upgrade[@]}" --dry-run=server --hide-secret > /dev/null
        # A failed dry run or verification-only run must never roll back a healthy release.
        if "${upgrade[@]}" && timeout 5m bash "$cloud/verify.sh" "$values" "$((BASE_REVISION + 1))"; then
            exit 0
        else
            failure=$?
        fi
        echo "::error::Upgrade or post-deployment checks failed. Checking revision $BASE_REVISION for recovery."
        if ! python3 "$cloud/../rollback.py" auto; then
            echo "::error::Automatic recovery failed. Inspect Helm history and the running pods."
        fi
        # Recovery must not turn a failed deployment into a successful CI run.
        exit "$failure"
        ;;
    verify)
        echo "No application image or chart changes. Checking the current release."
        bash "$cloud/verify.sh" "$values" "$BASE_REVISION"
        ;;
    *)
        echo "Unexpected deployment plan" >&2
        exit 1
        ;;
esac
