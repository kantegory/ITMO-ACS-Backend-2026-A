#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/unhappyjob"
LOCK_FILE="/tmp/unhappyjob-pull.lock"
SERVICES=(
  api-gateway
  auth-service
  profile-service
  resume-service
  job-service
  notification-service
)

exec 9>"$LOCK_FILE"
flock -n 9 || exit 0

cd "$APP_DIR"

get_image_ids() {
  for svc in "${SERVICES[@]}"; do
    docker image inspect --format '{{.Id}}' "ghcr.io/jubastik/acs-${svc}:latest" 2>/dev/null || true
  done | sort
}

BEFORE="$(get_image_ids)"
docker compose pull -q "${SERVICES[@]}" >/dev/null
AFTER="$(get_image_ids)"

if [[ "$BEFORE" != "$AFTER" ]]; then
  echo "[$(date -Iseconds)] Обнаружены обновленные образы, пересоздание контейнеров..."
  docker compose up -d --remove-orphans "${SERVICES[@]}"
  docker image prune -f
fi
