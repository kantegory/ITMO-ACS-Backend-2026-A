#!/usr/bin/env bash
set -euo pipefail

repo_dir=$(cd "${1:?Usage: deploy.sh CHECKOUT}" && pwd)
config_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export API_SOURCE="$repo_dir/БР1.1/Шафиков Максим/labs/lab1"
export APP_REVISION
APP_REVISION=$(git -C "$repo_dir" rev-parse --verify HEAD)
test -f "$API_SOURCE/Dockerfile"
cd "$repo_dir"

exec 9>"$config_dir/.deploy.lock"
flock 9

compose=(docker compose --env-file "$config_dir/.env" -f "$config_dir/compose.yaml")
current_api=$("${compose[@]}" ps --all --quiet api)
previous_image=
if [[ -n "$current_api" ]]; then
    previous_image=$(docker inspect --format '{{.Config.Image}}' "$current_api")
fi

printf 'Deploying revision %s\n' "$APP_REVISION"
"${compose[@]}" build api

if "${compose[@]}" up -d --wait --wait-timeout 120 --no-build &&
   curl --fail --silent --show-error --retry 12 --retry-connrefused \
        --retry-delay 2 --max-time 5 http://127.0.0.1/v1/skills --header "Host: 77.105.135.190" --output /dev/null; then
    printf 'Verified revision %s through Nginx (GET /v1/skills)\n' "$APP_REVISION"
    exit 0
fi

"${compose[@]}" logs --tail 50 api >&2
if [[ "$previous_image" == jobsearch-api:* && "$previous_image" != "jobsearch-api:$APP_REVISION" ]]; then
    printf 'Restoring %s\n' "$previous_image" >&2
    APP_REVISION="${previous_image#jobsearch-api:}" "${compose[@]}" up -d --wait --no-build api
fi
exit 1
