#!/usr/bin/env bash
set -euo pipefail

repo=${1:-https://github.com/100bench/ITMO-ACS-Backend-2026-A.git}
root=${2:-/opt/restaurant-booking}

sudo apt-get update
sudo apt-get install -y git curl ca-certificates openssl nginx docker.io docker-compose-v2
sudo systemctl enable --now docker nginx
sudo usermod -aG docker "$(id -un)"
sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 0750 "$root"
if [[ ! -d "$root/repo/.git" ]]; then
    git clone --branch main --single-branch "$repo" "$root/repo"
fi
if [[ ! -e "$root/.env" ]]; then
    umask 077
    printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\nGRAFANA_PASSWORD=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" "$(openssl rand -hex 16)" > "$root/.env"
fi

echo "После нового входа по SSH запустите scripts/deploy.sh из папки ДЗ6."
