#!/usr/bin/env bash
# Заполнение БД тестовыми данными для нагрузочных тестов (ДЗ10 / ЛР8).
#
# Данные создаются только через публичный API gateway; секреты не нужны.
# Скрипт идемпотентен: перед наполнением проверяет, сколько ресторанов уже есть,
# и создаёт недостающие до RESTAURANT_COUNT.
#
# Что создаётся:
#   * RESTAURANT_COUNT ресторанов (по умолчанию 100) в 3 городах:
#     Санкт-Петербург (60%, в т.ч. район «Центральный» — по нему фильтрует
#     нагрузочный сценарий), Москва (25%), Казань (15%);
#   * по TABLE_COUNT (5) столов и MENU_COUNT (8) блюд меню на каждый ресторан;
#   * отзыв на каждый новый ресторан от loadtest@example.com (userId=3);
#   * при COUNT_USERS > 1 — дополнительные пользователи loadtest+<n>@example.com
#     (пароль loadtest123) через POST /api/users под токеном doctest.
#
# Использование:
#   bash project/load-tests/scripts/seed-restaurants.sh
#   BASE_URL=http://localhost:8010 RESTAURANT_COUNT=150 bash project/load-tests/scripts/seed-restaurants.sh

set -euo pipefail

BASE_URL="${BASE_URL:-http://82.179.250.71:82}"
BASE_URL="${BASE_URL%/}"

DOC_EMAIL="${DOC_EMAIL:-doctest@example.com}"
DOC_PASSWORD="${DOC_PASSWORD:-secret123}"
LOADTEST_EMAIL="${LOADTEST_EMAIL:-loadtest@example.com}"
LOADTEST_PASSWORD="${LOADTEST_PASSWORD:-loadtest123}"

RESTAURANT_COUNT="${RESTAURANT_COUNT:-100}"
TABLE_COUNT="${TABLE_COUNT:-5}"
MENU_COUNT="${MENU_COUNT:-8}"
COUNT_USERS="${COUNT_USERS:-1}"
# Токен тот же, что в Secret app-secrets (INTERNAL_TOKEN в k8s); это не
# секрет для внешнего мира — он нужен только для POST /api/restaurants,
# /tables, /menu, /photos. Можно переопределить через окружение.
INTERNAL_TOKEN="${INTERNAL_TOKEN:-shared-internal-secret-token-change-me}"

command -v curl >/dev/null 2>&1 || { echo "нужен curl" >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || command -v python >/dev/null 2>&1 || {
  echo "нужен python3 (только для разбора JSON и арифметики)" >&2; exit 1;
}
PY="$(command -v python3 || command -v python)"

jget() {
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
  # api METHOD PATH [BODY] [TOKEN] [internal]
  local method="$1" path="$2" body="${3:-}" token="${4:-}" internal="${5:-}"
  local args=(-sS -X "$method" "$BASE_URL$path" -H "Accept: application/json")
  if [ -n "$body" ]; then
    args+=(-H "Content-Type: application/json" -d "$body")
  fi
  if [ -n "$token" ]; then
    args+=(-H "Authorization: Bearer $token")
  fi
  if [ -n "$internal" ]; then
    args+=(-H "X-Internal-Token: $INTERNAL_TOKEN")
  fi
  curl "${args[@]}"
}

echo "== BASE_URL=$BASE_URL, ресторанов: $RESTAURANT_COUNT, столов: $TABLE_COUNT, блюд: $MENU_COUNT, доп. пользователей: $((COUNT_USERS - 1))"

# --- 1. loadtest-пользователь (основной, от его имени создаются отзывы) ---
LT_LOGIN="$(api POST /api/auth/login "{\"email\":\"$LOADTEST_EMAIL\",\"password\":\"$LOADTEST_PASSWORD\"}")"
LT_TOKEN="$(jget "$LT_LOGIN" 'd.get("accessToken","")')"
if [ -z "$LT_TOKEN" ]; then
  echo "ОШИБКА: не удалось войти под $LOADTEST_EMAIL (сначала запустите seed-loadtest.sh): $LT_LOGIN" >&2
  exit 1
fi
LT_UID="$(api GET /api/users/me "" "$LT_TOKEN" | "$PY" -c 'import json,sys
try:
    print(json.load(sys.stdin).get("id",""))
except Exception:
    print("")')"
if [ -z "$LT_UID" ]; then
  echo "ОШИБКА: GET /api/users/me не вернул id" >&2
  exit 1
fi
echo "ok: loadtest-пользователь id=$LT_UID"

# --- 2. Дополнительные пользователи loadtest+<n>@example.com (если COUNT_USERS > 1) ---
if [ "$COUNT_USERS" -gt 1 ]; then
  DOC_LOGIN="$(api POST /api/auth/login "{\"email\":\"$DOC_EMAIL\",\"password\":\"$DOC_PASSWORD\"}")"
  DOC_TOKEN="$(jget "$DOC_LOGIN" 'd.get("accessToken","")')"
  if [ -z "$DOC_TOKEN" ]; then
    echo "ОШИБКА: не удалось войти под $DOC_EMAIL (нужен для POST /api/users)" >&2
    exit 1
  fi
  made=0
  for i in $(seq 2 "$COUNT_USERS"); do
    resp="$(api POST /api/users "{\"fullName\":\"Load Test $i\",\"email\":\"loadtest+$i@example.com\",\"password\":\"$LOADTEST_PASSWORD\"}" "$DOC_TOKEN")"
    if [ -n "$(jget "$resp" 'd.get("id","")')" ]; then
      made=$((made + 1))
    fi
  done
  echo "ok: добавлено доп. пользователей: $made"
fi

# --- 3. Рестораны / столы / меню ---
EXISTING="$(api GET "/api/restaurants" | "$PY" -c 'import json,sys
try:
    print(len(json.load(sys.stdin)))
except Exception:
    print(0)')"
echo "ok: ресторанов уже: $EXISTING"

CITIES=("Санкт-Петербург" "Санкт-Петербург" "Санкт-Петербург" "Санкт-Петербург" "Москва" "Казань")
CUISINES=("European" "Italian" "Russian" "Asian" "Georgian" "Japanese" "Mexican")
PRICES=("low" "medium" "high")
MENU_NAMES=("Pasta Carbonara" "Margherita" "Borscht" "Dumplings" "Caesar" "Ramen" "Khachapuri" "Tiramisu" "Steak" "Salmon" "Soup" "Salad")
DISTRICTS=("Центральный" "Приморский" "Выборгский" "Невский")

n="$EXISTING"
while [ "$n" -lt "$RESTAURANT_COUNT" ]; do
  # группы по 5: 4 «Санкт-Петербург» (80%: 3 Центральный + 1 Приморский), 1 из Москвы/Казани
  grp=$((n / 5))
  pos=$((n % 5))
  if [ "$pos" -lt 4 ]; then
    city="Санкт-Петербург"
    if [ "$pos" -lt 3 ]; then
      district="${DISTRICTS[0]}"
    else
      district="${DISTRICTS[1]}"
    fi
  else
    if [ $((grp % 2)) -eq 0 ]; then city="Москва"; else city="Казань"; fi
    district="${DISTRICTS[2]}"
  fi
  cuisine="${CUISINES[$((n % 7))]}"
  price="${PRICES[$((n % 3))]}"

  body="{\"name\":\"Load Restaurant $n\",\"description\":\"Load test data LR8\",\"address\":\"Testovaya ul., $n\",\"city\":\"$city\",\"district\":\"$district\",\"cuisineType\":\"$cuisine\",\"priceCategory\":\"$price\",\"phone\":\"+7-999-000-$(printf '%04d' "$n")\",\"openingTime\":\"10:00\",\"closingTime\":\"23:00\"}"
  rest="$(api POST "/api/restaurants" "$body" "" "internal")"
  rid="$(jget "$rest" 'd.get("id","")')"
  if [ -z "$rid" ]; then
    if [ "$(jget "$rest" 'd.get("code","")')" = "INVALID_INTERNAL_TOKEN" ]; then
      echo "ОШИБКА: gateway ответил INVALID_INTERNAL_TOKEN — передайте INTERNAL_TOKEN из Secret app-secrets:" >&2
      echo "  INTERNAL_TOKEN=... bash $0" >&2
    fi
    echo "ОШИБКА: ресторан не создан: $rest" >&2
    exit 1
  fi

  for t in $(seq 1 "$TABLE_COUNT"); do
    tb="{\"tableNumber\":\"T$t\",\"capacity\":$((2 + t * 2)),\"locationDescription\":\"Hall $t\",\"status\":\"active\"}"
    api POST "/api/restaurants/$rid/tables" "$tb" "" "internal" >/dev/null
  done

  for m in $(seq 0 $((MENU_COUNT - 1))); do
    mname="${MENU_NAMES[$((m % 12))]}"
    mb="{\"name\":\"$mname $n-$m\",\"description\":\"menu item\",\"price\":$((10 + m * 3)).50,\"category\":\"main\",\"isAvailable\":true}"
    api POST "/api/restaurants/$rid/menu" "$mb" "" "internal" >/dev/null
  done

  # отзыв на ресторан (один на пару loadtest-пользователь + ресторан)
  rb="{\"userId\":$LT_UID,\"restaurantId\":$rid,\"rating\":$((1 + n % 5)),\"comment\":\"loadtest review $n\"}"
  api POST "/api/reviews" "$rb" "$LT_TOKEN" >/dev/null

  n=$((n + 1))
  if [ $((n % 10)) -eq 0 ]; then
    echo "   ресторанов создано: $n / $RESTAURANT_COUNT"
  fi
done

echo "ok: ресторанов после наполнения: $n"
echo "ok: строк в БД (приблизительно): ресторанов $n, столов $((n * TABLE_COUNT)), блюд $((n * MENU_COUNT)), отзывов $n"
