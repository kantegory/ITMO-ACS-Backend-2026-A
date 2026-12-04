#!/usr/bin/env bash
# Фикс MTU для docker: без него контейнеры CarpetShop (например, сервисы,
# обращающиеся во внешнюю сеть при docker build / npm install) могут не иметь доступа в интернет.
# Запуск: chmod +x fix_docker_mtu.sh && ./fix_docker_mtu.sh
set -euo pipefail

cd "$(dirname "$0")"

UNIT=/lib/systemd/system/docker.service

# сохраним оригинальный unit один раз, чтобы можно было откатиться
if [ ! -f "$UNIT.bak" ]; then
    sudo cp "$UNIT" "$UNIT.bak"
fi

sudo cp docker.service "$UNIT"

sudo systemctl daemon-reload
sudo systemctl restart docker

echo "Текущий MTU моста docker0:"
ip link show docker0 | grep -o 'mtu [0-9]*'

echo
echo "Не забудьте: для сети docker compose нужно задать MTU в docker-compose.yml (см. README)."
echo "Откат: sudo cp $UNIT.bak $UNIT && sudo systemctl daemon-reload && sudo systemctl restart docker"
