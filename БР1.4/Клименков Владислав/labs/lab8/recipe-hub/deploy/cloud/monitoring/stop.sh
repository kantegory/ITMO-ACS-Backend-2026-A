#!/usr/bin/env bash
# Остановить локальный мониторинг, поднятый start.sh.

set -euo pipefail

MON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN_DIR="$MON_DIR/.run"

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }

log "Grafana (docker compose down)"
docker compose -f "$MON_DIR/docker-compose.yml" down >/dev/null 2>&1 || true

for name in prometheus kubectl-proxy; do
  pid_file="$RUN_DIR/$name.pid"
  [ -f "$pid_file" ] || continue
  pid="$(cat "$pid_file")"
  if kill -0 "$pid" 2>/dev/null; then
    log "останавливаю $name (pid $pid)"
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$pid_file"
done

log "мониторинг остановлен"
