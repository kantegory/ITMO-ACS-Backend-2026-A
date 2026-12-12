#!/usr/bin/env bash
# Запуск сценариев нагрузки. k6 берётся из контейнера, ставить его на узел не нужно.
#
#   ./run.sh smoke                 дымовой прогон
#   ./run.sh load                  базовый профиль
#   ./run.sh stress                поиск предела
#   ./run.sh spike                 всплеск
#   BASE=http://host ./run.sh load другой адрес приложения
set -euo pipefail

SCENARIO="${1:-smoke}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BASE="${BASE:-http://192.168.1.184}"
OUT="${HERE}/results"
mkdir -p "$OUT"

STAMP=$(date +%Y%m%d-%H%M%S)
echo "==> сценарий ${SCENARIO}, цель ${BASE}"

# контейнер k6 работает под своим uid и иначе не может писать сводку в results/
sudo docker run --rm -i \
  --user "$(id -u):$(id -g)" \
  --network host \
  -v "${HERE}:/scripts:ro" \
  -v "${OUT}:/out" \
  -e BASE="${BASE}" \
  grafana/k6:0.54.0 run \
    --summary-export "/out/${SCENARIO}-${STAMP}.json" \
    "/scripts/${SCENARIO}.js"

echo "==> сводка: ${OUT}/${SCENARIO}-${STAMP}.json"
