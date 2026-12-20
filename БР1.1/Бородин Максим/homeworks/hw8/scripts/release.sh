#!/usr/bin/env bash
set -euo pipefail

: "${REGISTRY:?}" "${TAG:?}" "${PUBLIC_URL:?}"
app=$(cd "$(dirname "$0")/../../.." && pwd)
ssh="$app/homeworks/hw6/scripts/ssh.sh"
cd "$app/labs/lab7"
bash deploy.sh --render > /dev/null
[[ $PUBLIC_URL =~ ^https?://[a-zA-Z0-9.-]+(:[0-9]+)?/?$ ]] || exit 1

tar -czf - deploy.sh k8s migrate.yaml -C "$app/homeworks/hw8/scripts" rollout.sh |
    bash "$ssh" "set -eu
        dir=\$(mktemp -d)
        trap 'rm -rf \"\$dir\"' EXIT
        cd \"\$dir\"
        tar -xzf -
        REGISTRY=$REGISTRY TAG=$TAG PUBLIC_URL=$PUBLIC_URL bash rollout.sh"
