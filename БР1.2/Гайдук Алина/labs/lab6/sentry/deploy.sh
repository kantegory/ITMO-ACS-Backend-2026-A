#!/usr/bin/env bash
set -euo pipefail

version=26.11.0
config_dir=$(cd -- "$(dirname -- "$0")" && pwd)
install_dir=${SENTRY_INSTALL_DIR:-$HOME/recipehub-sentry}
recipehub_network=${RECIPEHUB_NETWORK:-recipehub-lab5_recipehub_net}

sudo docker network inspect "$recipehub_network" >/dev/null

if [[ ! -d "$install_dir/.git" ]]; then
    git clone --depth 1 --branch "$version" https://github.com/getsentry/self-hosted.git "$install_dir"
fi
cd -- "$install_dir"
if [[ $(git describe --exact-match --tags HEAD) != "$version" ]]; then
    echo "Expected official self-hosted Sentry $version in $install_dir" >&2
    exit 1
fi

chmod 700 "$install_dir"
umask 077
if [[ ! -f .env.custom ]]; then
    cat > .env.custom <<EOF
COMPOSE_PROFILES=errors-only
SENTRY_BIND=127.0.0.1:9000
SENTRY_EVENT_RETENTION_DAYS=7
SENTRY_TASKWORKER_CONCURRENCY=2
RECIPEHUB_NETWORK=$recipehub_network
EOF
fi

cp -- "$config_dir/compose.override.yml" docker-compose.override.yml
if [[ ! -f sentry/config.yml ]]; then
    cp -- sentry/config.example.yml sentry/config.yml
    cat >> sentry/config.yml <<'EOF'

system.url-prefix: 'http://127.0.0.1:9000'
system.admin-email: 'admin@recipehub.test'
beacon.anonymous: true
beacon.record_cpu_ram_usage: false
EOF
fi
if [[ ! -f sentry/sentry.conf.py ]]; then
    cp -- sentry/sentry.conf.example.py sentry/sentry.conf.py
    printf '\nSENTRY_BEACON = False\n' >> sentry/sentry.conf.py
fi
# The containers read these bind mounts as their Sentry user. The checkout is private on the VM.
chmod 644 sentry/config.yml sentry/sentry.conf.py

if [[ ! -f .recipehub-installed ]]; then
    if ! sudo docker compose --env-file .env --env-file .env.custom pull --policy missing kafka; then
        if [[ $(uname -m) != x86_64 ]]; then
            exit 1
        fi
        # This linux/amd64 manifest matches confluentinc/cp-kafka:7.6.14 on Docker Hub.
        kafka_mirror=mirror.gcr.io/confluentinc/cp-kafka@sha256:46d5e54ce4d598c0bb8e8155688d71f3e0a821f203a854a8265a904a3a40a1d2
        sudo docker pull --platform linux/amd64 "$kafka_mirror"
        sudo docker tag "$kafka_mirror" confluentinc/cp-kafka:7.6.14
    fi
    sudo env COMPOSE_PARALLEL_LIMIT=1 bash install.sh \
        --skip-user-creation --no-report-self-hosted-issues --no-apply-automatic-config-updates
    touch .recipehub-installed
fi

sudo docker compose --parallel 2 --env-file .env --env-file .env.custom up --wait --wait-timeout 600
