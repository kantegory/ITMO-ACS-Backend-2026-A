#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(id -u) == 0 ]]
mkdir -p private runtime/metrics
chmod 700 private
if [[ ! -s private/admin ]]; then openssl rand -hex 24 >private/admin; fi
# Compose file secrets retain host ownership. Grafana runs as UID 472.
chown 472 private/admin
chmod 400 private/admin
docker network inspect itmo-lr6-monitor >/dev/null 2>&1 || docker network create itmo-lr6-monitor >/dev/null
gateway=$(docker network inspect itmo-lr6-monitor --format '{{(index .IPAM.Config 0).Gateway}}')
volume=$(docker inspect k3d-recipes-vk-server-0 --format '{{range .Mounts}}{{if eq .Destination "/var/log"}}{{.Name}}{{end}}{{end}}')
test -n "$volume"
printf 'K3S_LOG_VOLUME=%s\nMON_GATEWAY=%s\n' "$volume" "$gateway" > .env
printf '[{"targets":["%s:19100"]}]\n' "$gateway" > runtime/node-target.json
python3 inventory.py
cat >/etc/systemd/system/itmo-lr6-inventory.service <<UNIT
[Service]
Type=oneshot
ExecStart=/usr/bin/python3 $PWD/inventory.py
UNIT
cat >/etc/systemd/system/itmo-lr6-inventory.timer <<'UNIT'
[Timer]
OnBootSec=10
OnUnitInactiveSec=15
AccuracySec=1
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now itmo-lr6-inventory.timer
docker compose up -d
