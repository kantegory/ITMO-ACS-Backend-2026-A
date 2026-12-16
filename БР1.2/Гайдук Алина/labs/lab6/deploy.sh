#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")"

if (( EUID != 0 )); then
    exec sudo bash "$PWD/deploy.sh" "$@"
fi

if [[ ! -s .env ]]; then
    umask 077
    temporary_env=$(mktemp .env.XXXXXX)
    trap 'rm -f -- "$temporary_env"' EXIT
    printf 'GRAFANA_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 18)" > "$temporary_env"
    if [[ -n ${SUDO_UID:-} && -n ${SUDO_GID:-} ]]; then
        chown "$SUDO_UID:$SUDO_GID" "$temporary_env"
    fi
    mv -T -- "$temporary_env" .env
    trap - EXIT
fi

docker compose config --quiet
docker compose --parallel 1 pull --policy missing
docker compose run --rm --no-deps --entrypoint /bin/promtool prometheus \
    check config /etc/prometheus/prometheus.yml
docker compose run --rm --no-deps loki -config.file=/etc/loki/recipehub.yml -verify-config=true
docker compose run --rm --no-deps alloy validate /etc/alloy/config.alloy
docker compose up -d --wait --wait-timeout 120
docker compose ps
