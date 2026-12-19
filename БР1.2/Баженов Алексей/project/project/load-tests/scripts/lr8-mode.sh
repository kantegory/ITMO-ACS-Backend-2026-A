#!/usr/bin/env bash
# Переключение режима нагрузки ЛР8 (только namespace restaurant нашего кластера).
#   fixed    — выключить HPA и выставить 1 реплику (базовый прогон «до»):
#              kubectl -n restaurant delete hpa --all; scale deploy <d> --replicas=1
#   hpa      — применить репозиторные манифесты HPA (project/k8s/03-app/hpa.yaml с behavior)
#   status   — показать hpa / deploy(ready, requests, limits) / pods / top
#   limits <svc> <cpu-req> <cpu-lim> <mem-req> <mem-lim>
#              точечно поменять requests/limits у Deployment (без репо, временно)
#   clamp    — зажать все 5 сервисов по рецепту методички:
#              requests 50m/128Mi, limits 150m/256Mi (искусственная деградация)
#   normal   — вернуть лимиты из репо: 03-app/hpa.yaml + base-*.yaml (kubectl apply)
#
# Использование (из корня репо):
#   bash project/load-tests/scripts/lr8-mode.sh fixed
#   bash project/load-tests/scripts/lr8-mode.sh clamp
#   bash project/load-tests/scripts/lr8-mode.sh hpa
#   bash project/load-tests/scripts/lr8-mode.sh status

set -euo pipefail

NS="restaurant"
SERVICES="gateway auth-user-service restaurant-service reservation-service review-service"
MODE="${1:-status}"

scale_all() {
  local replicas="$1"
  for d in $SERVICES; do
    kubectl -n "$NS" scale deploy "$d" --replicas="$replicas" >/dev/null
  done
}

set_limits() {
  # set_limits cpu_req cpu_lim mem_req mem_lim
  for svc in $SERVICES; do
    kubectl -n "$NS" set resources "deploy/$svc" --containers="$svc" \
      --requests="cpu=$1,memory=$3" --limits="cpu=$2,memory=$4" >/dev/null
  done
}

case "$MODE" in
  fixed)
    for d in $SERVICES; do
      kubectl -n "$NS" delete hpa "$d" --ignore-not-found >/dev/null 2>&1 || true
    done
    scale_all 1
    echo "fixed: HPA удалены, реплики 1"
    kubectl -n "$NS" get deploy
    ;;
  clamp)
    for d in $SERVICES; do
      kubectl -n "$NS" delete hpa "$d" --ignore-not-found >/dev/null 2>&1 || true
    done
    scale_all 1
    set_limits 50m 150m 128Mi 256Mi
    echo "clamp: HPA удалены, 1 реплика, requests 50m/128Mi, limits 150m/256Mi"
    kubectl -n "$NS" get deploy -o custom-columns=NAME:.metadata.name,READY:.status.readyReplicas,REQ:.spec.template.spec.containers[0].resources.requests,PLIM:.spec.template.spec.containers[0].resources.limits
    ;;
  hpa)
    kubectl apply -f project/k8s/03-app/hpa.yaml
    echo "hpa: применены HPA из репо 03-app/hpa.yaml"
    kubectl -n "$NS" get hpa
    ;;
  status)
    echo "== hpa"; kubectl -n "$NS" get hpa 2>&1 || true
    echo "== deploy"
    kubectl -n "$NS" get deploy -o custom-columns=NAME:.metadata.name,READY:.status.readyReplicas,REQ:.spec.template.spec.containers[0].resources.requests,PLIM:.spec.template.spec.containers[0].resources.limits 2>&1
    echo "== pods"; kubectl -n "$NS" get pods --no-headers 2>&1 | awk '{print $1, $2, $3}' | head -30
    echo "== top"; kubectl top pods -n "$NS" --no-headers 2>&1 | head -30
    ;;
  limits)
    svc="${2:?svc}"; creq="${3:?cpu req}"; clim="${4:?cpu lim}"; mreq="${5:?mem req}"; mlim="${6:?mem lim}"
    kubectl -n "$NS" set resources "deploy/$svc" --containers="$svc" \
      --requests="cpu=$creq,memory=$mreq" --limits="cpu=$clim,memory=$mlim"
    ;;
  *)
    echo "usage: $0 fixed|clamp|hpa|status|limits <svc> <creq> <clim> <mreq> <mlim>" >&2
    exit 1
    ;;
esac
