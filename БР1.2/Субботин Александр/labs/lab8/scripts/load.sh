#!/usr/bin/env bash
# ЛР8: прогон профиля k6 из ДЗ10 против кластера ЛР7 с сохранением результатов.
#   ./scripts/load.sh stress baseline     # профиль (smoke|load|stress|spike) и метка прогона
# Результаты: results/<метка>/<профиль>.txt (вывод k6), <профиль>-summary.json,
#             <профиль>.window (начало/конец в unix-секундах — для графиков Grafana),
#             <профиль>-hpa.txt / -pods.txt (состояние после прогона).
set -euo pipefail
cd "$(dirname "$0")/.."
PROFILE=${1:-load}
LABEL=${2:-run}
BASE_URL=${BASE_URL:-https://rental.localtest.me}
K6_DIR="$PWD/../../homeworks/hw10/k6"
OUT="$PWD/results/$LABEL"
mkdir -p "$OUT"

echo "### $LABEL: профиль $PROFILE → $BASE_URL"
kubectl -n rental get deploy -o custom-columns='NAME:.metadata.name,REPLICAS:.spec.replicas,CPU_REQ:.spec.template.spec.containers[0].resources.requests.cpu,CPU_LIM:.spec.template.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.template.spec.containers[0].resources.limits.memory' \
  | tee "$OUT/$PROFILE-config.txt"
kubectl -n rental get hpa 2>/dev/null | tee -a "$OUT/$PROFILE-config.txt" || true

start=$(date +%s)
set +e
(cd "$K6_DIR" && k6 run --quiet -e PROFILE="$PROFILE" -e BASE_URL="$BASE_URL" -e SUMMARY_DIR="$OUT" rental.js) \
  > "$OUT/$PROFILE.txt" 2>&1
rc=$?
set -e
end=$(date +%s)
echo "$start $end" > "$OUT/$PROFILE.window"
kubectl -n rental get hpa > "$OUT/$PROFILE-hpa.txt" 2>&1 || true
kubectl -n rental get pods -o wide > "$OUT/$PROFILE-pods.txt"
kubectl -n rental top pods >> "$OUT/$PROFILE-pods.txt" 2>&1 || true
echo "k6 exit=$rc (99 = нарушены thresholds/SLO), $(( end - start )) с; результаты: $OUT"
