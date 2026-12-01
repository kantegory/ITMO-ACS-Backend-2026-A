#!/usr/bin/env bash
# Установка зависимостей для развёртывания CarpetShop (Ubuntu 22.04).
# Запускать от обычного пользователя (не root), у которого есть sudo:
#   chmod +x ubuntu.sh && ./ubuntu.sh
#
# Node.js и PostgreSQL на хост НЕ ставим: все 5 микросервисов, PostgreSQL,
# RabbitMQ и nginx-gateway работают внутри Docker-контейнеров.
# На хосте нужны только Docker (+ compose-plugin), git и nginx (внешний reverse proxy).
set -euo pipefail

# Если скрипт запущен через sudo, $USER равен root, поэтому берём реального пользователя
TARGET_USER="${SUDO_USER:-$USER}"

# обновим пакеты и репозитории
sudo apt-get update
sudo apt-get upgrade -y

# установим базовые утилиты (git нужен, чтобы клонировать проект в /var/www/apps)
sudo apt-get install -y curl git ca-certificates gnupg apt-transport-https lsb-release

# установим nginx (внешний reverse proxy: порт 80 -> api-gateway контейнера на :8000)
sudo apt-get install -y nginx

# установим докер из официального репозитория
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
# docker-compose-plugin даёт команду `docker compose` (нужна для docker-compose.yml проекта)
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# включим автозапуск docker и nginx
sudo systemctl enable --now docker
sudo systemctl enable --now nginx

# добавим пользователя в группу docker (чтобы не писать sudo перед docker)
sudo usermod -aG docker "$TARGET_USER"

# --- Опционально: HTTPS (нужен домен, для голого IP certbot не работает) ---
# sudo apt-get install -y python3-certbot-nginx
# sudo certbot --nginx -d your-domain.example

echo
echo "Готово. Перезайдите по ssh, чтобы права группы docker применились, затем проверьте:"
echo "  docker ps && docker compose version && nginx -v"
