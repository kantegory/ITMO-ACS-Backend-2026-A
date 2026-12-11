#!/usr/bin/env bash
#
# Оркестратор прогона нагрузочного теста.
#
#   ./run.sh [профиль] [сценарий]
#   PROFILE=baseline SCENARIO=read ./run.sh
#
# Результаты складываются в results/<время>-<профиль>-<сценарий>/:
#   meta.txt              — паспорт прогона (коммит, профиль, база, k6)
#   k6.log                — полный вывод k6
#   k6-summary-export.json — стандартная выгрузка k6 (JWT пользователей вырезаны)
#   summary.json          — метрики прогона (без JWT)
#   summary.md            — таблицы для отчёта
#   metrics.csv           — по эндпоинтам
#   report.html           — самодостаточный HTML-отчёт с графиком
#
# Скрипт не поднимает и не гасит стенд: это отдельные команды deploy/cloud.

set -euo pipefail
set -o pipefail

cd "$(dirname "$0")"

PROFILE="${1:-${PROFILE:-smoke}}"
SCENARIO="${2:-${SCENARIO:-mixed}}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RUN_ID="${RUN_ID:-lt${STAMP}}"
OUT_DIR="${OUT_DIR:-results/${STAMP}-${PROFILE}-${SCENARIO}}"
BASE_URL="${BASE_URL:-http://localhost:3000/api}"

mkdir -p "$OUT_DIR"
SCRIPT="$(pwd)/main.js"
REPO_ROOT="$(cd .. && pwd)"

{
    echo "profile=${PROFILE}"
    echo "scenario=${SCENARIO}"
    echo "run_id=${RUN_ID}"
    echo "base_url=${BASE_URL}"
    echo "started_at=${STAMP}"
    echo "commit=$(git -C "$REPO_ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"
    echo "branch=$(git -C "$REPO_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
    echo "k6=$(k6 version 2>/dev/null | head -1)"
    echo "host=$(uname -srm)"
    echo "target_rps=${TARGET_RPS:-20}"
    echo "seed_users=${SEED_USERS:-10}"
    echo "seed_recipes=${SEED_RECIPES:-30}"
} > "$OUT_DIR/meta.txt"

ARGS=(run --no-usage-report --summary-export=k6-summary-export.json)

# Если задан адрес Prometheus — дополнительно отправляем метрики туда.
if [[ -n "${K6_PROMETHEUS_RW_SERVER_URL:-}" ]]; then
    export K6_PROMETHEUS_RW_TREND_STATS="${K6_PROMETHEUS_RW_TREND_STATS:-p(90),p(95),p(99),avg,min,max}"
    export K6_PROMETHEUS_RW_PUSH_INTERVAL="${K6_PROMETHEUS_RW_PUSH_INTERVAL:-5s}"
    ARGS+=(--out experimental-prometheus-rw)
fi

echo "Прогон: профиль=${PROFILE}, сценарий=${SCENARIO}, база=${BASE_URL}"
echo "Результаты: ${OUT_DIR}"

set +e
(
    cd "$OUT_DIR"
    PROFILE="$PROFILE" \
    SCENARIO="$SCENARIO" \
    RUN_ID="$RUN_ID" \
    BASE_URL="$BASE_URL" \
        k6 "${ARGS[@]}" "$SCRIPT"
) 2>&1 | tee "$OUT_DIR/k6.log"
STATUS=${PIPESTATUS[0]}
set -e

{
    echo "exit_code=${STATUS}"
    echo "finished_at=$(date -u +%Y%m%dT%H%M%SZ)"
} >> "$OUT_DIR/meta.txt"

# k6 кладёт в --summary-export весь объект setup_data, включая JWT пользователей.
# В артефактах токены не нужны (и не должны попадать в git) — вычищаем их.
if [[ -f "$OUT_DIR/k6-summary-export.json" ]]; then
    python3 - "$OUT_DIR/k6-summary-export.json" <<'PY'
import json
import sys

path = sys.argv[1]
with open(path, encoding="utf-8") as fh:
    data = json.load(fh)
for user in (data.get("setup_data") or {}).get("users") or []:
    if "token" in user:
        user["token"] = "<redacted>"
with open(path, "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False, indent=2)
PY
fi

echo "Готово, код k6: ${STATUS}. Отчёт: ${OUT_DIR}/report.html"
exit "$STATUS"
