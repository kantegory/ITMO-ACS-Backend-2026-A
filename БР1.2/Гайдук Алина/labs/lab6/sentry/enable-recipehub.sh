#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd)
labs_dir=$(cd -- "${1:-$script_dir/../..}" && pwd)
recipehub_root=${RECIPEHUB_ROOT:-/opt/recipehub}
services=(gateway identity-service catalog-service recipe-service blog-service engagement-service)

if [[ ! -s "$script_dir/.env" ]]; then
    echo "Set RECIPEHUB_SENTRY_DSN in $script_dir/.env first" >&2
    exit 1
fi

compose=(sudo env RECIPEHUB_IMAGE_TAG=lab6-sentry
    RECIPEHUB_POSTGRES_INIT_SQL="$recipehub_root/init-multiple-databases.sql"
    docker compose --project-name recipehub-lab5 --env-file "$recipehub_root/.env"
    --env-file "$script_dir/.env"
    -f "$labs_dir/lab3/docker-compose.yml" -f "$labs_dir/lab4/compose.server.yaml"
    -f "$script_dir/recipehub.compose.yml")

"${compose[@]}" config --quiet
"${compose[@]}" --parallel 1 build "${services[@]}"
"${compose[@]}" --parallel 2 up --no-deps --wait --wait-timeout 180 "${services[@]}"
