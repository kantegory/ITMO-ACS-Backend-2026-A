#!/usr/bin/env bash
set -euo pipefail

source_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
base=/opt/jobsearch
repo=https://github.com/MrAmfix/ITMO-ACS-Backend-2026-A.git
branch=hw4-lab2-hw5-lab3

case "${1:-}" in
    manual)
        apt-get update
        DEBIAN_FRONTEND=noninteractive apt-get install -y docker.io docker-compose-v2 nginx git curl openssl
        systemctl enable --now docker nginx
        id jobsearch >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/jobsearch jobsearch
        usermod -aG docker jobsearch

        install -d -o root -g jobsearch -m 0750 "$base"
        install -o root -g jobsearch -m 0750 "$source_dir/deploy.sh" "$base/deploy.sh"
        install -o root -g jobsearch -m 0640 "$source_dir/compose.yaml" "$base/compose.yaml"
        if [[ ! -e "$base/.deploy.lock" ]]; then
            install -o jobsearch -g jobsearch -m 0600 /dev/null "$base/.deploy.lock"
        fi
        if [[ ! -e "$base/.env" ]]; then
            db_password=$(openssl rand -hex 32)
            jwt_secret=$(openssl rand -hex 32)
            install -o root -g jobsearch -m 0640 /dev/null "$base/.env"
            printf 'POSTGRES_PASSWORD=%s\nJWT_SECRET=%s\n' "$db_password" "$jwt_secret" > "$base/.env"
        fi

        install -m 0644 "$source_dir/nginx-jobsearch.conf" /etc/nginx/sites-available/jobsearch
        ln -sfn /etc/nginx/sites-available/jobsearch /etc/nginx/sites-enabled/jobsearch
        nginx -t
        systemctl reload nginx

        if [[ ! -d "$base/manual/.git" ]]; then
            install -d -o jobsearch -g jobsearch -m 0750 "$base/manual"
            runuser -u jobsearch -- git clone --single-branch --branch "$branch" "$repo" "$base/manual"
        fi
        runuser -u jobsearch -- git -C "$base/manual" pull --ff-only
        runuser -u jobsearch -- "$base/deploy.sh" "$base/manual"
        ;;
    ci)
        cd "$base"
        DEBIAN_FRONTEND=noninteractive apt-get install -y python3-venv
        python3 -m venv "$base/venv"
        "$base/venv/bin/pip" install 'buildbot[bundle]==4.3.0'
        if [[ ! -e "$base/ci/buildbot.tac" ]]; then
            install -d -o jobsearch -g jobsearch -m 0750 "$base/ci"
            runuser -u jobsearch -- "$base/venv/bin/buildbot" create-master "$base/ci"
        fi
        install -o root -g jobsearch -m 0640 "$source_dir/master.cfg" "$base/ci/master.cfg"
        runuser -u jobsearch -- "$base/venv/bin/buildbot" checkconfig "$base/ci"
        install -m 0644 "$source_dir/jobsearch-ci.service" /etc/systemd/system/jobsearch-ci.service
        systemctl daemon-reload
        systemctl enable jobsearch-ci
        systemctl restart jobsearch-ci
        ;;
    *)
        printf 'Usage: %s {manual|ci}\n' "$0" >&2
        exit 2
        ;;
esac
