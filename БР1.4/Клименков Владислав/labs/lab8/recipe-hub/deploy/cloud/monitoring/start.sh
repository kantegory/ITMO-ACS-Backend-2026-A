#!/usr/bin/env bash
# Поднять локальный мониторинг для нагрузочных испытаний стенда:
#   kubectl proxy  -> Prometheus (сбор метрик kubelet/cAdvisor) -> Grafana.
#
# Всё слушает только 127.0.0.1 и ничего не занимает в кластере, поэтому
# результаты нагрузки не искажаются. k6 пишет сюда же через remote-write.
#
#   ./start.sh          # поднять всё
#   ./stop.sh           # остановить
#
# Требует: kubectl с контекстом стенда (make deploy его настраивает),
# бинарник Prometheus (PROMETHEUS_BIN или prometheus в PATH), Docker
# с образом grafana/grafana.

set -euo pipefail

MON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLOUD_DIR="$(cd "$MON_DIR/.." && pwd)"
RUN_DIR="$MON_DIR/.run"

PROXY_PORT="${PROXY_PORT:-8001}"
PROM_PORT="${PROM_PORT:-9090}"
GRAFANA_PORT="${GRAFANA_PORT:-3010}"

PROM_BIN="${PROMETHEUS_BIN:-$(command -v prometheus || ls -d "$HOME"/.local/opt/prometheus-*/prometheus 2>/dev/null | tail -1 || true)}"

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2; exit 1; }

[ -n "$PROM_BIN" ] && [ -x "$PROM_BIN" ] || die "не найден prometheus (задайте PROMETHEUS_BIN)"
command -v docker >/dev/null 2>&1 || die "не найден docker"

mkdir -p "$RUN_DIR/targets" "$RUN_DIR/data" "$RUN_DIR/logs" "$RUN_DIR/grafana-data"

# Контекст кластера: если он уже настроен — используем как есть, иначе берём
# из terraform через общий lib.sh (тот же путь, что у make deploy).
if ! kubectl config current-context >/dev/null 2>&1; then
  # shellcheck disable=SC1091
  source "$CLOUD_DIR/scripts/lib.sh"
  kubeconfig
fi

started=0

# --- kubectl proxy ---------------------------------------------------------
if ! curl -sf --max-time 2 "http://127.0.0.1:$PROXY_PORT/version" >/dev/null 2>&1; then
  log "kubectl proxy на 127.0.0.1:$PROXY_PORT"
  kubectl proxy --port="$PROXY_PORT" --address=127.0.0.1 \
    >"$RUN_DIR/logs/kubectl-proxy.log" 2>&1 &
  echo $! > "$RUN_DIR/kubectl-proxy.pid"
  for _ in $(seq 1 30); do
    curl -sf --max-time 2 "http://127.0.0.1:$PROXY_PORT/version" >/dev/null 2>&1 && break
    sleep 1
  done
  curl -sf --max-time 2 "http://127.0.0.1:$PROXY_PORT/version" >/dev/null 2>&1 \
    || die "kubectl proxy не поднялся, см. $RUN_DIR/logs/kubectl-proxy.log"
  started=1
else
  log "kubectl proxy уже слушает $PROXY_PORT"
fi

# --- Prometheus ------------------------------------------------------------
log "таргеты узлов"
"$MON_DIR/refresh-targets.sh"

sed "s|@MON_DIR@|$MON_DIR|g" "$MON_DIR/prometheus.yml.tmpl" > "$RUN_DIR/prometheus.yml"
"$(dirname "$PROM_BIN")/promtool" check config "$RUN_DIR/prometheus.yml" >/dev/null \
  || die "promtool не принял $RUN_DIR/prometheus.yml"

if ! curl -sf --max-time 2 "http://127.0.0.1:$PROM_PORT/-/ready" >/dev/null 2>&1; then
  log "Prometheus на 127.0.0.1:$PROM_PORT"
  "$PROM_BIN" \
    --config.file="$RUN_DIR/prometheus.yml" \
    --storage.tsdb.path="$RUN_DIR/data" \
    --storage.tsdb.retention.time=3d \
    --web.listen-address="127.0.0.1:$PROM_PORT" \
    --web.enable-remote-write-receiver \
    --web.enable-lifecycle \
    >"$RUN_DIR/logs/prometheus.log" 2>&1 &
  echo $! > "$RUN_DIR/prometheus.pid"
  for _ in $(seq 1 30); do
    curl -sf --max-time 2 "http://127.0.0.1:$PROM_PORT/-/ready" >/dev/null 2>&1 && break
    sleep 1
  done
  curl -sf --max-time 2 "http://127.0.0.1:$PROM_PORT/-/ready" >/dev/null 2>&1 \
    || die "Prometheus не поднялся, см. $RUN_DIR/logs/prometheus.log"
  started=1
else
  log "Prometheus уже слушает $PROM_PORT"
fi

# --- Grafana ---------------------------------------------------------------
log "Grafana (docker compose)"
docker compose -f "$MON_DIR/docker-compose.yml" up -d --remove-orphans >/dev/null
for _ in $(seq 1 60); do
  curl -sf --max-time 2 "http://127.0.0.1:$GRAFANA_PORT/api/health" >/dev/null 2>&1 && break
  sleep 1
done
curl -sf --max-time 2 "http://127.0.0.1:$GRAFANA_PORT/api/health" >/dev/null 2>&1 \
  || die "Grafana не поднялась: docker logs recipehub-loadtest-grafana"

if [ "$started" = "1" ]; then
  log "готово"
fi
log "Grafana:    http://127.0.0.1:$GRAFANA_PORT  (admin/admin)"
log "Prometheus: http://127.0.0.1:$PROM_PORT"
log "k6:         K6_PROMETHEUS_RW_SERVER_URL=http://127.0.0.1:$PROM_PORT/api/v1/write"
