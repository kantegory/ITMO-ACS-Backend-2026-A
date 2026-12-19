#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
docker network inspect jobsearch_default >/dev/null

if [[ ! -e .env ]]; then
    password=$(openssl rand -hex 24)
    node_address=$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')
    umask 077
    printf 'GRAFANA_ADMIN_PASSWORD=%s\nNODE_EXPORTER_ADDRESS=%s\n' "$password" "$node_address" > .env
fi

docker compose config --quiet
docker compose up -d
