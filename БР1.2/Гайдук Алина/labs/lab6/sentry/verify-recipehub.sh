#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "$0")" && pwd)
network=${RECIPEHUB_NETWORK:-recipehub-lab5_recipehub_net}
dsn=$(sed -n 's/^RECIPEHUB_SENTRY_DSN=//p' "$script_dir/.env")
if [[ -z "$dsn" ]]; then
    echo "Set RECIPEHUB_SENTRY_DSN in $script_dir/.env first" >&2
    exit 1
fi

endpoint=http://127.0.0.1/api/v1/dish-types
curl -fsS --max-time 8 -o /dev/null -w 'RecipeHub before test: HTTP %{http_code}\n' "$endpoint"

sudo docker run --rm --network "$network" \
    --env SENTRY_DSN="$dsn" --env SENTRY_ENVIRONMENT=recipehub-lab6 \
    --env CATALOG_SERVICE_URL=http://127.0.0.1:1 \
    --entrypoint /bin/sh recipehub-gateway:lab6-sentry -eu -c '
    /app/recipehub &
    gateway=$!
    trap '\''kill -TERM "$gateway" 2>/dev/null || true; wait "$gateway"'\'' EXIT

    for attempt in $(seq 1 20); do
        if wget -T 1 -qO /dev/null http://127.0.0.1:8080/healthz; then
            break
        fi
        sleep 1
    done

    response=$(wget -T 5 -S -O /dev/null http://127.0.0.1:8080/api/v1/dish-types 2>&1 || true)
    printf "%s\n" "$response" | grep -E "HTTP/[0-9.]+ 502 "
'

curl -fsS --max-time 8 -o /dev/null -w 'RecipeHub after test: HTTP %{http_code}\n' "$endpoint"
