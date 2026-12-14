#!/usr/bin/env bash
# Генерирует inventories/local/hosts.yml для локальной ВМ Lima (порт SSH и ключ
# Lima выделяет сама). Создать ВМ:
#   limactl start --name=ansible-lab --cpus=4 --memory=4 --mount-none \
#     --set '.portForwards=[{"guestPort":80,"hostPort":18080}]' template://debian-12
set -euo pipefail
NAME=${1:-ansible-lab}
cd "$(dirname "$0")/.."
CFG="$HOME/.lima/$NAME/ssh.config"
[[ -f "$CFG" ]] || { echo "нет $CFG — ВМ $NAME не создана"; exit 1; }
get() { awk -v k="$1" '$1==k {print $2; exit}' "$CFG" | tr -d '"'; }
cat > inventories/local/hosts.yml <<YAML
# сгенерировано scripts/lima-inventory.sh для ВМ Lima "$NAME"
all:
  children:
    rental:
      hosts:
        lima-$NAME:
          ansible_host: $(get Hostname)
          ansible_port: $(get Port)
          ansible_user: $(get User)
          ansible_ssh_private_key_file: $(get IdentityFile)
          # в локальной ВМ nginx отвечает на любое имя (адрес — http://localhost:18080)
          nginx_server_names: ["_"]
YAML
echo "inventories/local/hosts.yml: $(get Hostname):$(get Port) ($(get User))"
