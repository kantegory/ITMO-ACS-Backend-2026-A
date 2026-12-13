#!/usr/bin/env bash
# ЛР7: поведенческие проверки отказоустойчивости (для отчёта и защиты).
#   ./scripts/checks.sh pod       — удалить pod, кластер восстанавливает реплику
#   ./scripts/checks.sh rollout   — выкатить gateway v2 (версия видна в /health), откатить rollout undo
#   ./scripts/checks.sh drain     — drain ноды: PDB не даёт потерять сервис, трафик идёт
#   ./scripts/checks.sh all
set -euo pipefail
cd "$(dirname "$0")/.."
NS=rental
URL=https://rental.localtest.me
hr() { printf '\n\033[1;36m### %s\033[0m\n' "$*"; }
code() { curl -sk -m 3 -o /dev/null -w '%{http_code}' "$1"; }
ver() { curl -sk -m 3 "$URL/health" | sed -E 's/.*"version":"([^"]*)".*/\1/'; }
# ingress-nginx обновляет upstream'ы через ~1–2 с после rollout — ждём, пока все ответы одной версии
ver_settled() { local v; for _ in $(seq 1 20); do v=$(ver); [[ "$v" == "$1" ]] && [[ "$(ver)$(ver)" == "$1$1" ]] && break; sleep 0.5; done; echo "$v"; }

# фоновая проверка доступности: код ответа на чтение каталога раз в 0.2 с
probe_start() { : > /tmp/rental-probe.log; (while true; do echo "$(date +%T) $(code $URL/api/v1/properties?limit=1)" >> /tmp/rental-probe.log; sleep 0.2; done) & PROBE=$!; }
probe_stop() { kill "$PROBE" 2>/dev/null || true; wait "$PROBE" 2>/dev/null || true
  echo "запросов: $(wc -l < /tmp/rental-probe.log), не 200: $(grep -vc ' 200$' /tmp/rental-probe.log || true)"; }

check_pod() {
  hr "1. удаление pod'а user-service"
  kubectl -n $NS get pods -l app.kubernetes.io/name=user-service -o wide
  victim=$(kubectl -n $NS get pods -l app.kubernetes.io/name=user-service -o jsonpath='{.items[0].metadata.name}')
  probe_start
  kubectl -n $NS delete pod "$victim" --wait=false
  sleep 2; kubectl -n $NS get pods -l app.kubernetes.io/name=user-service
  kubectl -n $NS rollout status deploy/user-service --timeout=120s
  probe_stop
  kubectl -n $NS get pods -l app.kubernetes.io/name=user-service -o wide
}

check_rollout() {
  hr "2. выкатка api-gateway v2 и откат"
  echo "до выкатки: /health version=$(ver)"
  probe_start
  kubectl -n $NS set image deploy/api-gateway api-gateway=rental/api-gateway:v2
  kubectl -n $NS annotate deploy/api-gateway kubernetes.io/change-cause="v2: новая версия api-gateway" --overwrite
  kubectl -n $NS rollout status deploy/api-gateway --timeout=180s
  probe_stop
  echo "после выкатки: /health version=$(ver_settled v2)"
  kubectl -n $NS rollout history deploy/api-gateway
  probe_start
  kubectl -n $NS rollout undo deploy/api-gateway
  kubectl -n $NS rollout status deploy/api-gateway --timeout=180s
  probe_stop
  echo "после undo: /health version=$(ver_settled lab7)"
  kubectl -n $NS get deploy api-gateway -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
}

check_drain() {
  hr "3. drain ноды с PDB"
  # нода с репликой api-gateway, но без postgres/rabbitmq: их тома local-path привязаны к ноде,
  # и после drain pod ждал бы uncordon (в облаке — managed PostgreSQL и сетевые диски).
  # Loki с таким же томом допускается: Promtail буферизует логи и досылает их после uncordon
  stateful=$(kubectl -n $NS get pods -l 'app.kubernetes.io/name in (postgres,rabbitmq)' -o jsonpath='{.items[*].spec.nodeName}')
  node=""
  for n in $(kubectl -n $NS get pods -l app.kubernetes.io/name=api-gateway -o jsonpath='{.items[*].spec.nodeName}'); do
    [[ " $stateful " == *" $n "* ]] || { node=$n; break; }
  done
  [[ -n "$node" ]] || { echo "все реплики gateway на нодах со stateful-сервисами — пропуск"; return; }
  echo "нода: $node (stateful-сервисы на: $stateful)"
  kubectl get pdb -n $NS
  probe_start
  kubectl drain "$node" --ignore-daemonsets --delete-emptydir-data --timeout=180s
  kubectl -n $NS get pods -o wide | grep -E 'NAME|api-gateway|user-service'
  probe_stop
  kubectl uncordon "$node"
  kubectl -n monitoring rollout status statefulset/loki --timeout=180s
}

case "${1:-all}" in
  pod) check_pod ;;
  rollout) check_rollout ;;
  drain) check_drain ;;
  all) check_pod; check_rollout; check_drain ;;
esac
