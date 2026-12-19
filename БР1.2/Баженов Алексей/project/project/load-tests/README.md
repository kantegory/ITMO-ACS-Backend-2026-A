# Нагрузочное тестирование Restaurant Booking (ДЗ10 + ЛР8)

Сценарии и профили нагрузки на [Grafana k6](https://grafana.com/docs/k6/latest/)
2.x для микросервисного приложения **Restaurant Booking** (gateway + 4 сервиса +
PostgreSQL 16 + RabbitMQ).

| Файл | Назначение |
|---|---|
| `load-test.js` | основной сценарий ДЗ10: микс чтения (~80%) и записи/авторизации (~20%), `setup()`/`teardown()`, `thresholds` |
| `config.js` | `BASE_URL`, тестовые данные, профили `smoke`/`load`/`stress`/`spike`, пороги SLO |
| `load-test-reviews.js` | отдельный сценарий `POST /api/reviews` (отзыв один на пару «пользователь–ресторан») |
| `load-test-filter.js` | сценарий ЛР8: только фильтры (+ сортировка) `GET /api/restaurants` — тяжёлые для БД выборки |
| `scripts/seed-loadtest.sh` | идемпотентно создаёт `loadtest@example.com / loadtest123`, проверяет ресторан и стол |
| `scripts/seed-restaurants.sh` | наполнение БД для ЛР8: 100 ресторанов (СПб/Москва/Казань), 5 столов и 8 блюд на каждый, отзывы |
| `scripts/lr8-mode.sh` | переключение режима ЛР8 на стенде: `fixed` / `clamp` / `hpa` / `status` / `limits` |
| `mock-gateway.js` | мок gateway+сервисов для локальной проверки сценариев без стенда |

## Быстрый старт

```bash
# 0. k6.exe для Windows (один раз), v2.4.0:
#    https://github.com/grafana/k6/releases/download/v2.4.0/k6-v2.4.0-windows-amd64.zip

# 1. Тестовые данные (создаёт loadtest@example.com / loadtest123)
bash project/load-tests/scripts/seed-loadtest.sh

# 2. Smoke (2 VU, 30 сек) — валидность сценария и авторизации
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=smoke project/load-tests/load-test.js

# 3. Load (50 RPS, ~8 мин) — проверка SLO
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=load project/load-tests/load-test.js

# 4. Stress (ступени до 300 RPS) или Spike (скачок до 250 RPS на 20 сек)
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=stress project/load-tests/load-test.js
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=spike  project/load-tests/load-test.js

# 5. Отзывы (однократно, на свежих данных)
k6 run -e BASE_URL=http://82.179.250.71:82 project/load-tests/load-test-reviews.js
```

Локальный стенд (Docker Compose): `BASE_URL=http://localhost:8010`.

## Микс трафика (`userFlow`, ДЗ10)

| Вес | Действие | Метод и путь (через gateway) | Группа SLO (`endpoint`) |
|---:|---|---|---|
| 25% | список ресторанов с фильтром по городу | `GET /api/restaurants?city=…` | `list` |
| 10% | карточка ресторана | `GET /api/restaurants/:id` | `read` |
| 10% | меню | `GET /api/restaurants/:id/menu` | `menu` |
| 15% | столы | `GET /api/restaurants/:id/tables` | `list` |
| 20% | отзывы + рейтинг | `GET /api/reviews/restaurant/:id` | `reviews` |
| 5% | логин (bcrypt на CPU) | `POST /api/auth/login` | `login` |
| 5% | отмена брони | `DELETE /api/reservations/:id` | `reservation_write` |
| 10% | создание брони | `POST /api/reservations` | `reservation_write` |

Итого 80% чтение / 20% запись и авторизация.

В `setup()`: один логин, проверка ресторана/стола/`userId`, создание пула
из `MAX_ACTIVE_RESERVATIONS` (20) броней для сценария отмены.

## Профили нагрузки (ДЗ10)

| Профиль | Модель | Ступени | Длительность | Цель |
|---|---|---|---|---|
| `smoke` | закрытая, `constant-vus` | 2 VU, think time 0.5–1.5 с | 30 с | скрипт валиден, авторизация и проверки проходят |
| `load` | открытая, `ramping-arrival-rate` | 20 → 50 RPS (1 мин), удержание 50 RPS (5 мин), спад (2 мин) | ~8 мин | держать SLO при штатных 50 RPS |
| `stress` | открытая, `ramping-arrival-rate` | 50 → 100 → 150 → 200 → 300 RPS по 2 мин | ~10 мин | найти точку деградации; latency-пороги отключены, только `http_req_failed < 5%` |
| `spike` | открытая, `ramping-arrival-rate` | 20 RPS → 250 RPS на 20 с → обратно | ~3 мин | переживает ли кластер пиковый всплеск |

## Пороги SLO (`thresholds` в `config.js`)

| Группа (`endpoint`) | p95 | p99 | Error rate |
|---|---|---|---|
| Чтение: `list`, `read`, `menu`, `reviews` | < 300 мс | < 800 мс | — |
| Запись: `reservation_write` | < 500 мс | < 1200 мс | — |
| Логин: `login` | < 600 мс | < 1500 мс | — |
| Вся система: `http_req_failed` | — | — | < 1% |
| Вся система: `business_errors` | — | — | < 1% |

## ЛР8: нагрузочное тестирование и HPA

### Наполнение БД

```bash
bash project/load-tests/scripts/seed-loadtest.sh        # сначала базовый пользователь
bash project/load-tests/scripts/seed-restaurants.sh     # 100 ресторанов + 500 столов + 800 блюд + 100 отзывов
```

Скрипт `seed-restaurants.sh` создаёт рестораны только через gateway
(`POST /api/restaurants` требует `X-Internal-Token`; значение берётся из
Secret `app-secrets` → `INTERNAL_TOKEN` текущего кластера, по умолчанию
`shared-internal-secret-token-change-me`). Пользователи создаются через
`POST /api/users` под токеном `doctest@example.com`. Скрипт идемпотентен.

Для сценария `load-test-filter.js` нужны деньги в фильтрах; он шлёт только:

```
GET /api/restaurants?city=…&district=…&cuisineType=…&priceCategory=…&sort=…
```

`ramping-arrival-rate` 20 → 50 RPS, удержание 5 мин, спад; порог только по
`http_req_duration{endpoint:filter}` (p95 < 300 мс, p99 < 800 мс).

### Режимы стенда (`scripts/lr8-mode.sh`, только ns `restaurant`)

| Команда | Что делает |
|---|---|
| `lr8-mode.sh clamp` | удалить HPA, 1 реплика каждому Deployment, `requests 50m/128Mi`, `limits 150m/256Mi` (искусственная деградация для базового прогона «до») |
| `lr8-mode.sh fixed` | удалить HPA, 1 реплика (лимиты не трогает) |
| `lr8-mode.sh hpa` | применить `project/k8s/03-app/hpa.yaml` (с `behavior`) |
| `lr8-mode.sh status` | hpa / deploy / pods / top |
| `lr8-mode.sh limits <svc> <creq> <clim> <mreq> <mlim>` | точечно поменять лимиты Deployment |

### Ход прогонов ЛР8

1. **Базовый «до»**: `lr8-mode.sh clamp` → `k6 run -e PROFILE=load` → нарушение
   SLO (p95 секунды, ~46–50% ошибок, CPU throttling) — узкое место: зажатый
   `limits.cpu 150m` на один под.
2. **Тюнинг**: лимиты из репо — `requests 100m`, `limits 1000m` (CPU), память
   128/512 Mi (gateway, auth) и 192/768 Mi (restaurant, reservation, review);
   `lr8-mode.sh hpa`.
3. **Повторный «после» с HPA**: `k6 run -e PROFILE=load` → HPA масштабирует
   (gateway/restaurant/auth до 3 реплик, reservation до 2), SLO держатся,
   после спада реплики возвращаются к `minReplicas=1` (stabilizationWindow 180 с).
4. **Фильтры** (проверка БД): `stub=0` → `k6 run project/load-tests/load-test-filter.js`
   при наполненной БД; сравнить p95/p99 до и после добавления индексов
   (если деградация видна — индексировать `city`, `district`, `cuisineType`).

HPA (`project/k8s/03-app/hpa.yaml`, применён и на сервере): 5 HPA по CPU 70%,
min 1, max 3, `behavior`: scaleUp — stabilization 0, +100%/30 с или +2 pod/30 с;
scaleDown — stabilization 180 с, −50%/60 с.

## Особенности API, учтённые в сценариях

- Бизнес-ошибки сервисов приходят с HTTP 200 и телом `{ message, error: CODE }`
  (`TABLE_BUSY`, `TABLE_NOT_FOUND`, `REVIEW_ALREADY_EXISTS`, `USER_NOT_FOUND`…).
  k6 считает такие ответы успешными, поэтому в сценарии добавлена метрика
  `business_errors` (`Rate`) и проверка «нет бизнес-ошибки».
- `/api/reservations*`, `/api/reviews*`, `/api/users/*` защищены JWT gateway
  (401/403 JSON), поэтому токен получается один раз в `setup()`.
- Отмена брони (`DELETE`) не проверяет статус: повторный `DELETE` идемпотентен.
- `POST /api/restaurants|tables|menu|photos` требуют `X-Internal-Token`
  (middleware `internalAuthMiddleware`), значение — из Secret `app-secrets`.
- В `load-test-reviews.js` проверено оба поведения: первый POST — `success: true`,
  повторный — `REVIEW_ALREADY_EXISTS`.

## Подготовка тестовых данных

`scripts/seed-loadtest.sh` (bash + curl + python3, Windows: Git Bash / WSL):

1. вход под `doctest@example.com` (нужен, чтобы создать пользователя через
   `POST /api/users`, который gateway защищает JWT);
2. создание `loadtest@example.com` / `loadtest123` (повторный запуск безопасен);
3. проверка ресторана `RESTAURANT_ID` (1 — «Doc Bistro») и стола `TABLE_ID` (1);
   при отсутствии — создаёт «Loadtest Bistro» и стол LT1 через `X-Internal-Token`;
4. печатает команду запуска k6.

## Локальная проверка без стенда

`mock-gateway.js` — Express-мок (нужен `node_modules` с `express`) с теми же
путями и ответами, что у gateway+сервисов: в нём проверены `smoke`, `load`
(полный прогон: ~19,8 тыс. запросов, 0 ошибок, все пороги зелёные) и
`load-test-reviews.js`. Это проверка **валидности сценариев**, а не
производительности: цифры latency мока ничего не говорят о кластере.

## Ограничения

- Количественные результаты для отчёта (скриншот пробного прогона с метриками)
  получаются прогоном на стенде: `scripts/seed-loadtest.sh` → `k6 run -e PROFILE=smoke`.
- Стол может держать только одну подтверждённую бронь (по ТЗ; в текущем коде
  валидация занятости — `TODO isAvailable = true`). Поэтому сценарий отмены
  и создания брони написан так, чтобы не зависеть от этой проверки.
- `seed-restaurants.sh` требует `INTERNAL_TOKEN`, совпадающий с Secret
  `app-secrets` кластера; при `INVALID_INTERNAL_TOKEN` скрипт подсказывает
  передать его через переменную окружения.
