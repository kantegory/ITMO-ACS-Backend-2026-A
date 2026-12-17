#!/usr/bin/env bash
set -euo pipefail

DEPLOY_USER="${1:-${SUDO_USER:-ubuntu}}"
APP_DIR="/opt/restaurant-booking"

echo "==> Обновление пакетов"
apt-get update
apt-get upgrade -y
apt-get install -y ca-certificates curl gnupg git ufw nginx

echo "==> Установка Docker Engine + compose plugin"
if ! command -v docker >/dev/null; then
  apt-get install -y docker.io docker-compose-v2 docker-buildx
fi

if [ ! -f /etc/docker/daemon.json ]; then
  mkdir -p /etc/docker
  cat > /etc/docker/daemon.json <<'EOF'
{
  "registry-mirrors": ["https://dockerhub.timeweb.cloud"],
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
  systemctl restart docker
fi
systemctl enable --now docker
usermod -aG docker "$DEPLOY_USER"

echo "==> Каталог приложения $APP_DIR"
mkdir -p "$APP_DIR"
chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"

echo "==> Файрвол: открыты только SSH и HTTP(S)"
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

echo "==> Готово. Перелогиньтесь, чтобы группа docker применилась к $DEPLOY_USER"
docker --version
docker compose version
nginx -v
