#!/usr/bin/env bash
# render-db-topology.sh — сгенерировать манифесты PostgreSQL с потоковой репликацией
# (StatefulSet + headless Service + read-only Service) для одной из 4 баз.
#
# Использование:
#   ./scripts/render-db-topology.sh auth-db | kubectl apply -f -
#   ./scripts/render-db-topology.sh restaurant-db > /tmp/restaurant-db.yaml && kubectl apply -f /tmp/restaurant-db.yaml
#
# Шаблон один: k8s/overlays/prod/replication/statefulset.yaml. Скрипт подставляет
# имя базы и ключи Secret. Это «второй проход» поверх StatefulSet из базового набора:
# применяется ПОСЛЕ него и заменяет однорепликационные StatefulSet'ы на 2-репликационные
# с primary (pod-0) и standby (pod-1).
set -euo pipefail

DB="${1:-}"
if [ -z "$DB" ]; then
    echo "usage: $0 <auth-db|restaurant-db|reservation-db|review-db>" >&2
    exit 1
fi

case "$DB" in
    auth-db)        KEY_PREFIX="AUTH" ;;
    restaurant-db)  KEY_PREFIX="RESTAURANT" ;;
    reservation-db) KEY_PREFIX="RESERVATION" ;;
    review-db)      KEY_PREFIX="REVIEW" ;;
    *) echo "unknown db: $DB (ожидается auth-db|restaurant-db|reservation-db|review-db)" >&2; exit 1 ;;
esac

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TEMPLATE="$SCRIPT_DIR/../k8s/overlays/prod/replication/statefulset.yaml"

sed \
    -e "s|__DB_NAME__|$DB|g" \
    -e "s|__NAME_KEY__|${KEY_PREFIX}_DB_NAME|g" \
    -e "s|__USER_KEY__|${KEY_PREFIX}_DB_USER|g" \
    -e "s|__PASS_KEY__|${KEY_PREFIX}_DB_PASSWORD|g" \
    "$TEMPLATE"
