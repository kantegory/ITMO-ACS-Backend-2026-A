#!/usr/bin/env bash
# Подготовка тестовых данных для нагрузочных тестов Restaurant Booking (ДЗ10).
#
# Что делает (идемпотентно, только через публичный API gateway; секретов нет):
#   1. POST /api/auth/login под doctest@example.com (нужен для POST /api/users,
#      т.к. gateway защищает /api/users/* JWT).
#   2. Создаёт loadtest-пользователя loadtest@example.com (если ещё нет).
#   3. Логинится под ним, получает userId через GET /api/users/me.
#   4. Проверяет, есть ли ресторан LOADTEST_RESTAURANT_ID (по умолчанию 1,
#      «Doc Bistro» из ДЗ9); если нет — создаёт «Loadtest Bistro» через
#      POST /api/restaurants с заголовком X-Internal-Token (INTERNAL_TOKEN,
#      по умолчанию shared-internal-secret-token из настроек сервисов).
#   5. Проверяет стол LOADTEST_TABLE_ID (по умолчанию 1) в ресторане; если
#      нет — создаёт стол «LT1» вместимостью 4.
#   6. Печатает готовую команду запуска k6.
#
# Использование:
#   bash project/load-tests/scripts/seed-loadtest.sh
#   BASE_URL=http://localhost:8010 bash project/load-tests/scripts/seed-loadtest.sh
#
# Переменные окружения:
#   BASE_URL                 — http://82.179.250.71:82 (по умолчанию)
#   DOC_EMAIL / DOC_PASSWORD — doctest@example.com / secret123 (для POST /api/users)
#   LOADTEST_EMAIL / LOADTEST_PASSWORD — loadtest@example.com / loadtest123
#   RESTAURANT_ID / TABLE_ID — 1 / 1 (существующие данные ДЗ9)

set -euo pipefail

BASE_URL="${BASE_URL:-http://82.179.250.71:82}"
BASE_URL="${BASE_URL%/}"

DOC_EMAIL="${DOC_EMAIL:-doctest@example.com}"
DOC_PASSWORD="${DOC_PASSWORD:-secret123}"

LOADTEST_EMAIL="${LOADTEST_EMAIL:-loadtest@example.com}"
LOADTEST_PASSWORD="${LOADTEST_PASSWORD:-loadtest123}"
LOADTEST_NAME="${LOADTEST_NAME:-Load Test}"

RESTAURANT_ID="${RESTAURANT_ID:-1}"
TABLE_ID="${TABLE_ID:-1}"
INTERNAL_TOKEN="${INTERNAL_TOKEN:-shared-internal-secret-token}"

command -v curl >/dev/null 2>&1 || { echo "нужен curl" >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || command -v python >/dev/null 2>&1 || {
  echo "нужен python3 (только для разбора JSON)" >&2; exit 1;
}
PY="$(command -v python3 || command -v python)"

jget() {
  # $1 — JSON строка, $2 — python-выражение для поля (d — распарсенный JSON)
  "$PY" -c 'import json,sys
try:
    d=json.loads(sys.argv[1])
except Exception:
    d={}
try:
    print(eval(sys.argv[2]))
except Exception:
    print("")' "$1" "$2"
}

api() {
  # api METHOD PATH [BODY] [TOKEN]
  local method="$1" path="$2" body="${3:-}" token="${4:-}"
  local args=(-sS -X "$method" "$BASE_URL$path" -H "Accept: application/json")
  if [ -n "$body" ]; then
    args+=(-H "Content-Type: application/json" -d "$body")
  fi
  if [ -n "$token" ]; then
    args+=(-H "Authorization: Bearer $token")
  fi
  curl "${args[@]}"
}

echo "== BASE_URL=$BASE_URL"

# --- 1. Вход под doctest (нужен для POST /api/users) ---
DOC_LOGIN_BODY="$(api POST /api/auth/login "{\"email\":\"$DOC_EMAIL\",\"password\":\"$DOC_PASSWORD\"}")"
DOC_TOKEN="$(jget "$DOC_LOGIN_BODY" 'd.get("accessToken","")')"
if [ -z "$DOC_TOKEN" ]; then
  echo "ОШИБКА: не удалось войти под $DOC_EMAIL: $DOC_LOGIN_BODY" >&2
  exit 1
fi
echo "ok: вход под $DOC_EMAIL"

# --- 2. Создать loadtest-пользователя (если нет) ---
CREATE_BODY="$(api POST /api/users "{\"fullName\":\"$LOADTEST_NAME\",\"email\":\"$LOADTEST_EMAIL\",\"password\":\"$LOADTEST_PASSWORD\"}" "$DOC_TOKEN")"
if echo "$CREATE_BODY" | grep -qi 'duplicate\|already'; then
  echo "ok: пользователь $LOADTEST_EMAIL уже существует"
else
  echo "ok: пользователь $LOADTEST_EMAIL создан"
fi

# --- 3. Войти под loadtest и получить userId ---
LT_LOGIN_BODY="$(api POST /api/auth/login "{\"email\":\"$LOADTEST_EMAIL\",\"password\":\"$LOADTEST_PASSWORD\"}")"
LT_TOKEN="$(jget "$LT_LOGIN_BODY" 'd.get("accessToken","")')"
if [ -z "$LT_TOKEN" ]; then
  echo "ОШИБКА: не удалось войти под $LOADTEST_EMAIL: $LT_LOGIN_BODY" >&2
  exit 1
fi
ME_BODY="$(api GET /api/users/me "" "$LT_TOKEN")"
USER_ID="$(jget "$ME_BODY" 'd.get("id","")')"
if [ -z "$USER_ID" ]; then
  echo "ОШИБКА: GET /api/users/me не вернул id: $ME_BODY" >&2
  exit 1
fi
echo "ok: loadtest-пользователь id=$USER_ID ($LOADTEST_EMAIL)"

# --- 4. Ресторан ---
REST_BODY="$(api GET "/api/restaurants/$RESTAURANT_ID")"
if [ "$(jget "$REST_BODY" 'd.get("id","")')" != "$RESTAURANT_ID" ]; then
  REST_CREATE_BODY="$(curl -sS -X POST "$BASE_URL/api/restaurants" \
    -H "Content-Type: application/json" -H "Accept: application/json" \
    -H "X-Internal-Token: $INTERNAL_TOKEN" \
    -d "{\"name\":\"Loadtest Bistro\",\"description\":\"Load tests (ДЗ10)\",\"address\":\"ул. Нагрузочная, 1\",\"city\":\"Санкт-Петербург\",\"district\":\"Центральный\",\"cuisineType\":\"European\",\"priceCategory\":\"medium\",\"phone\":\"+7-999-000-00-00\",\"openingTime\":\"10:00\",\"closingTime\":\"23:00\"}")"
  RESTAURANT_ID="$(jget "$REST_CREATE_BODY" 'd.get("id","")')"
  if [ -z "$RESTAURANT_ID" ]; then
    echo "ОШИБКА: не удалось создать ресторан: $REST_CREATE_BODY" >&2
    exit 1
  fi
  echo "ok: ресторан создан id=$RESTAURANT_ID (Loadtest Bistro)"
else
  echo "ok: ресторан id=$RESTAURANT_ID найден ($(jget "$REST_BODY" 'd.get("name","")'))"
fi

# --- 5. Стол ---
TABLES_BODY="$(api GET "/api/restaurants/$RESTAURANT_ID/tables")"
HAS_TABLE="$("$PY" -c 'import json,sys
try:
    ts=json.loads(sys.argv[1]); tid=int(sys.argv[2])
    print("1" if any(int(t.get("id",-1))==tid for t in ts) else "")
except Exception:
    print("")' "$TABLES_BODY" "$TABLE_ID")"
if [ "$HAS_TABLE" != "1" ]; then
  TABLE_BODY="$(curl -sS -X POST "$BASE_URL/api/restaurants/$RESTAURANT_ID/tables" \
    -H "Content-Type: application/json" -H "Accept: application/json" \
    -H "X-Internal-Token: $INTERNAL_TOKEN" \
    -d "{\"tableNumber\":\"LT$TABLE_ID\",\"capacity\":4,\"locationDescription\":\"У окна\",\"status\":\"active\"}")"
  TABLE_ID="$(jget "$TABLE_BODY" 'd.get("id","")')"
  if [ -z "$TABLE_ID" ]; then
    echo "ОШИБКА: не удалось создать стол: $TABLE_BODY" >&2
    exit 1
  fi
  echo "ok: стол создан id=$TABLE_ID"
else
  echo "ok: стол id=$TABLE_ID найден в ресторане $RESTAURANT_ID"
fi

echo
echo "Готово. Данные для прогона:"
echo "  TEST_EMAIL=$LOADTEST_EMAIL TEST_PASSWORD=$LOADTEST_PASSWORD"
echo "  RESTAURANT_ID=$RESTAURANT_ID TABLE_ID=$TABLE_ID"
echo
echo "Запуск k6:"
echo "  k6 run -e BASE_URL=$BASE_URL -e PROFILE=smoke -e TEST_EMAIL=$LOADTEST_EMAIL -e TEST_PASSWORD=$LOADTEST_PASSWORD -e RESTAURANT_ID=$RESTAURANT_ID -e TABLE_ID=$TABLE_ID project/load-tests/load-test.js"
