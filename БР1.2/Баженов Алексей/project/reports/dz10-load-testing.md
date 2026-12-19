# Нагрузочное тестирование (ДЗ10)

> Сценарии, профили и SLO для микросервисного приложения **Restaurant Booking** (ITMO ACS Backend, 2026). Инструмент — Grafana k6 2.x. Каталог сценариев: `project/load-tests/`.

## 1. Задача и исходное окружение

Разработать сценарии и профили нагрузочного тестирования для ключевых эндпоинтов микросервисного приложения Restaurant Booking, определить базовые метрики производительности (RPS, latency p95/p99, error rate) и целевые SLA/SLO, проверить работоспособность сценариев.

Проверка работоспособности по условию ДЗ10 — «на локальном или тестовом окружении (достаточно прогона Smoke/небольшого Load)». Живой стенд в момент выполнения не поднимался, поэтому сценарии проверены статически (k6 inspect) и прогонами на локальном моке gateway; пробный Smoke-прогон на стенде пользователь выполняет позже и вставляет скриншот (раздел 6.3).

Приложение: API Gateway + 4 микросервиса на Node.js/TypeScript (auth-user-service, restaurant-service, reservation-service, review-service), 4 базы PostgreSQL 16 (primary + standby, StatefulSet), RabbitMQ. Стенд — k3d-кластер restaurant-booking на сервере 82.179.250.71; внешний вход — nginx :82 → gateway :8010.

| Компонент | Версия / адрес |
|---|---|
| Репозиторий | github.com/Nillkiga/ITMO-ACS-Backend-2026-project |
| Стенд (cloud) | http://82.179.250.71:82 (nginx :82 → gateway :8010) |
| Локальный запуск | Docker Compose, gateway http://localhost:8010 |
| Инструмент | Grafana k6 2.4.0 (k6.exe, Windows amd64) |
| Каталог сценариев | project/load-tests/ |

## 2. Выбор инструмента и перечень тестируемых эндпоинтов

### 2.1. Выбор инструмента

Из трёх инструментов курса (Grafana k6, Locust, Artillery) выбран Grafana k6 2.x: сценарии пишутся на JavaScript — как весь проект; пороги SLO (thresholds) встроены в тест и дают ненулевой код возврата при нарушении; открытая модель (arrival rate) из коробки; готовый бинарник k6.exe для Windows и запуск в CI без Python-окружения.

| Критерий | Grafana k6 2.x | Locust 2.47.x | Artillery 2.0.x |
|---|---|---|---|
| Язык сценариев | JavaScript/TS (как проект) | Python | YAML + JS-хуки |
| Пороги pass/fail | thresholds в конфиге теста | через события/скрипт | ensure-плагин |
| Модель нагрузки | VU и arrival-rate | VU (gevent) | arrivalRate / rampTo |
| Выбор | используется | — | — |

### 2.2. Эндпоинты и распределение трафика

Сценарий — одна точка входа userFlow() в project/load-tests/load-test.js. Каждая итерация — один «клик» пользователя из взвешенного микса. Целевой микс: ~80% чтение / ~20% запись и авторизация (реалистичное соотношение для сервиса бронирования столиков).

| Вес | Операция | Метод и путь через gateway | Группа SLO (endpoint) |
|---|---|---|---|
| 25% | Список ресторанов с фильтром по городу | GET /api/restaurants?city=… | list |
| 10% | Карточка ресторана | GET /api/restaurants/{id} | read |
| 10% | Меню | GET /api/restaurants/{id}/menu | menu |
| 15% | Столы ресторана | GET /api/restaurants/{id}/tables | list |
| 20% | Отзывы и рейтинг | GET /api/reviews/restaurant/{id} | reviews |
| 5% | Авторизация: логин (bcrypt) | POST /api/auth/login | login |
| 5% | Отменить бронь | DELETE /api/reservations/{id} | reservation_write |
| 10% | Создать бронь | POST /api/reservations | reservation_write |

Итого чтение 80% (список 25, карточка 10, меню 10, столы 15, отзывы 20), запись и авторизация 20% (логин 5, отмена 5, создание брони 10).

Запись отзыва (POST /api/reviews) вынесена в отдельный сценарий load-test-reviews.js: отзыв один на пару «пользователь–ресторан», поэтому его включают однократно на свежих данных.

Почему в миксе две доли на брони (5% отмена + 10% создание): по ТЗ стол может держать только одну подтверждённую бронь (в текущем коде проверка занятости — TODO isAvailable = true). Поэтому каждая отмена сопровождается новой бронью: число подтверждённых броней в БД не растёт, нагрузка на запись и RabbitMQ постоянна. Пул id для отмены из 20 броней создаётся в setup().

Авторизация: JWT-токен получается один раз в setup() (POST /api/auth/login), проверяются ресторан, стол и userId (GET /api/users/me). Защищённые маршруты gateway (/api/reservations*, /api/reviews*, /api/users/*) получают заголовок Authorization: Bearer <JWT>. Отдельной доли на «плохой» логин нет: логин проверяет корректный сценарий, а отказы gateway (401/403) попадают в порог http_req_failed.

Особенность API: бизнес-ошибки сервисов (TABLE_BUSY, TABLE_NOT_FOUND, REVIEW_ALREADY_EXISTS, USER_NOT_FOUND и т.п.) возвращаются с HTTP 200 и телом { message, error: CODE }. k6 считает их успешными, поэтому в сценарии введена кастомная метрика business_errors (Rate) и проверка «нет бизнес-ошибки».

## 3. Таблица целевых SLI/SLO/SLA

SLI — измеряемая метрика (перцентили времени ответа, доля ошибок); SLO — целевой порог; SLA — договорённость с заказчиком, чуть мягче SLO с запасом на реакцию. Пороги SLO заданы прямо в тесте (thresholds в project/load-tests/config.js).

| Сценарий / эндпоинты | SLI (метрика k6) | SLO (порог) | Целевой RPS | SLA (мягче SLO) |
|---|---|---|---|---|
| Чтение: список, карточка, меню, столы, отзывы | http_req_duration{endpoint:list\|read\|menu\|reviews} | p95 < 300 мс, p99 < 800 мс | 40 RPS (80% от 50) | p95 < 500 мс, p99 < 1000 мс |
| Запись: создание/отмена брони | http_req_duration{endpoint:reservation_write} | p95 < 500 мс, p99 < 1200 мс | 10 RPS (20% от 50) | p95 < 800 мс, p99 < 1500 мс |
| Авторизация: логин (bcrypt) | http_req_duration{endpoint:login} | p95 < 600 мс, p99 < 1500 мс | 2,5 RPS (5% от 50) | p95 < 900 мс, p99 < 2000 мс |
| Вся система: ошибки | http_req_failed (5xx/сеть/4xx) | rate < 1% | 50 RPS суммарно | rate < 2% |
| Вся система: бизнес-ошибки | business_errors (HTTP 200 + error: CODE) | rate < 1% | 50 RPS суммарно | rate < 2% |

Обоснование цифр:

- 50 RPS — рабочий трафик учебного стенда: 40 RPS чтения + 10 RPS записи/логина. Из него следуют целевые RPS по группам выше. Для Stress верхняя ступень 300 RPS (6× Load) — ищем точку деградации; для Spike — скачок до 250 RPS (5× Load) на 20 сек.
- Чтение p95 < 300 мс: чтение из PostgreSQL на одном поде с холодными кэшами укладывается в сотни миллисекунд; 300 мс — комфортный порог для учебного проекта.
- Запись p95 < 500 мс: POST/DELETE брони содержат два внутренних HTTP-вызова (auth-user-service и restaurant-service, таймаут клиентов 3 сек) и публикацию события в RabbitMQ.
- Логин p95 < 600 мс: bcrypt (checkPassword → bcrypt.compareSync, раунды 8) намеренно нагружает CPU, поэтому порог выше, чем у чтения.
- Error rate < 1%: допускаются единичные сетевые сбои; в Stress-профиле latency-пороги отключены, проверяется только http_req_failed < 5%.

## 4. Профили нагрузки

Четыре профиля в project/load-tests/config.js; выбор — переменной PROFILE. Smoke — закрытая модель (constant-vus, think time 0.5–1.5 с); Load, Stress, Spike — открытая модель (ramping-arrival-rate): задаётся целевой RPS итераций, а k6 сам добавляет VU при тормозящем сервере (без coordinated omission — при деградации нагрузка не проваливается вместе с ним).

| Профиль | Модель / executor | Ступени | Длительность | Цель |
|---|---|---|---|---|
| smoke | constant-vus (закрытая) | 2 VU, think time 0.5–1.5 с | 30 с | сценарий валиден, авторизация и проверки проходят |
| load | ramping-arrival-rate (открытая) | 20 → 50 RPS за 1 мин; удержание 50 RPS 5 мин; спад 1 мин | ~8 мин | держать SLO при рабочих 50 RPS |
| stress | ramping-arrival-rate (открытая) | 50 → 100 → 150 → 200 → 300 RPS по 2 мин; спад 1 мин | ~10 мин | найти точку деградации (breakpoint) |
| spike | ramping-arrival-rate (открытая) | 20 RPS 1 мин → 250 RPS 20 с → 20 RPS 1 мин | ~3 мин | переживает ли кластер пиковый всплеск |

VU: Load — 50 предвыделенных, максимум 150; Stress/Spike — 100/400. Параметр MAX_ACTIVE_RESERVATIONS (по умолчанию 20) задаёт размер пула броней для отмены, создаваемого в setup().

Пороги SLO по профилям: smoke, load и spike — полный набор thresholds из таблицы раздела 3; stress — только http_req_failed < 5% (latency-пороги намеренно отключены: цель — найти деградацию, а не пройти порог).

Команды запуска:

```text
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=smoke  project/load-tests/load-test.js
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=load   project/load-tests/load-test.js
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=stress project/load-tests/load-test.js
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=spike  project/load-tests/load-test.js
k6 run -e BASE_URL=http://82.179.250.71:82 project/load-tests/load-test-reviews.js
```

## 5. Код сценариев

Каталог в репозитории: project/load-tests/ (полное описание — README.md).

```text
project/load-tests/
├── load-test.js            сценарий userFlow(): микс 80% чтение / 20% запись+логин, setup/teardown
├── config.js               BASE_URL, тестовые данные, профили (smoke/load/stress/spike), thresholds SLO
├── load-test-reviews.js    отдельный сценарий POST /api/reviews (первый POST vs REVIEW_ALREADY_EXISTS)
├── scripts/seed-loadtest.sh  идемпотентная подготовка тестовых данных через API
├── mock-gateway.js         мок gateway+сервисов для локальной проверки сценариев без стенда
└── README.md               документация каталога
```

Ключевой фрагмент load-test.js — выбор действия по весам и проверка ответа:

```text
export function userFlow(data) {
  const roll = Math.random() * 100;
  if (roll < 25) {             // 25% — список ресторанов с фильтром по городу
    const res = http.get(`${BASE_URL}/api/restaurants?city=${encodeURIComponent(data.city)}`,
      { headers: jsonHeaders(), tags: { endpoint: "list" } });
    check(res, { "list: HTTP 200": (r) => r.status === 200,
                 "list: массив": (r) => Array.isArray(r.json()) });
  } else if (roll < 80) {      // 35..80: карточка, меню, столы, отзывы
    ...
  } else if (roll < 85) {      // 5% — логин (bcrypt)
    ...
  } else {                     // 10% — POST /api/reservations
    const res = http.post(`${BASE_URL}/api/reservations`, payload,
      { headers: authHeaders(token), tags: { endpoint: "reservation_write" } });
    checkBusiness(res, "reservation_create");
  }
}
```

Проверка бизнес-ошибок (HTTP 200 + error: CODE) и метрика business_errors:

```text
export const businessErrors = new Rate("business_errors");

function checkBusiness(res, label) {
  let body = null, hasError = false;
  try { body = res.json(); hasError = body && body.error !== undefined; } catch (_) {}
  businessErrors.add(hasError ? 1 : 0);
  return check(res, { [`${label}: HTTP 200`]: (r) => r.status === 200,
                      [`${label}: нет бизнес-ошибки`]: () => !hasError });
}
```

Пороги SLO (config.js, фрагмент):

```text
export function thresholds(profile = PROFILE) {
  if (profile === "stress") return { http_req_failed: ["rate<0.05"] };
  return {
    http_req_failed: ["rate<0.01"],
    business_errors: ["rate<0.01"],
    "http_req_duration{endpoint:read}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:list}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:menu}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:reviews}": ["p(95)<300", "p(99)<800"],
    "http_req_duration{endpoint:reservation_write}": ["p(95)<500", "p(99)<1200"],
    "http_req_duration{endpoint:login}": ["p(95)<600", "p(99)<1500"],
  };
}
```

Профили (config.js, фрагмент — load и stress):

```text
load: {
  executor: "ramping-arrival-rate", exec: "userFlow",
  startRate: 20, timeUnit: "1s", preAllocatedVUs: 50, maxVUs: 150,
  stages: [ { duration: "1m", target: 50 }, { duration: "5m", target: 50 },
             { duration: "1m", target: 20 }, { duration: "1m", target: 0 } ],
},
stress: {
  executor: "ramping-arrival-rate", exec: "userFlow",
  startRate: 20, timeUnit: "1s", preAllocatedVUs: 100, maxVUs: 400,
  stages: [ { duration: "1m", target: 50 }, { duration: "2m", target: 100 },
             { duration: "2m", target: 150 }, { duration: "2m", target: 200 },
             { duration: "2m", target: 300 }, { duration: "1m", target: 0 } ],
},
```

## 6. Проверка работоспособности сценариев

6.1. Статическая проверка. Сценарии загружены в k6 2.4.0 без ошибок, профили и thresholds разворачиваются как задумано:

```text
> k6 inspect project/load-tests/load-test.js -e PROFILE=load
  scenarios.user_flow: executor=ramping-arrival-rate, startRate=20, preAllocatedVUs=50,
                       maxVUs=150, stages=1m@50 5m@50 1m@20 1m@0
  thresholds: http_req_failed rate<0.01, business_errors rate<0.01,
    http_req_duration{endpoint:read|list|menu|reviews} p(95)<300, p(99)<800,
    http_req_duration{endpoint:reservation_write} p(95)<500, p(99)<1200,
    http_req_duration{endpoint:login} p(95)<600, p(99)<1500
> k6 inspect project/load-tests/load-test.js -e PROFILE=stress
  thresholds: http_req_failed rate<0.05
```

6.2. Локальная проверка сценариев на моке. Живой стенд в момент выполнения ДЗ10 не поднимался (кластер restaurant-booking на сервере не запущен, чужие контейнеры не трогались). Для проверки валидности сценариев использован project/load-tests/mock-gateway.js — Express-мок gateway и 4 сервисов с теми же путями и ответами (включая бизнес-ошибки). Прогон:

```text
node project/load-tests/mock-gateway.js 18010
k6 run -e BASE_URL=http://127.0.0.1:18010 -e PROFILE=smoke -e MAX_ACTIVE_RESERVATIONS=2 project/load-tests/load-test.js
```

Результат smoke на моке: 120 checks из 120 успешны (выполнены все группы: list, read, menu, tables, reviews, login, reservation_create, reservation_cancel), http_req_failed 0.00%, business_errors 0.00%, все thresholds зелёные (p95 по чтению ~1–1,5 мс, логин ~30 мс — имитация bcrypt).

Полный прогон load (50 RPS, ~8 мин) на моке: 19 806 HTTP-запросов за прогон (~41,3 RPS итераций), iterations 19 799, http_req_failed 0.00%, business_errors 0.00% (0 из 3 021), пороги thresholds пройдены. Сценарий load-test-reviews.js: первый POST — success, повторный — REVIEW_ALREADY_EXISTS, checks 100%, http_req_failed 0.00%.

Эти цифры подтверждают только валидность сценариев и проверок: latency мока ничего не говорят о производительности кластера.

6.3. Пробный прогон на стенде (скриншот). Для отчёта нужен пробный прогон smoke на живом стенде. Порядок:

```text
bash project/load-tests/scripts/seed-loadtest.sh
k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=smoke project/load-tests/load-test.js
```

seed-loadtest.sh создаёт отдельного loadtest-пользователя loadtest@example.com / loadtest123, проверяет ресторан (RESTAURANT_ID=1, «Doc Bistro») и стол (TABLE_ID=1), при отсутствии — создаёт «Loadtest Bistro» и стол LT1 через заголовок X-Internal-Token. Скрипт идемпотентен.

Ожидаемый вывод (структура; цифры заполняются после прогона):

```text
  █ THRESHOLDS
    http_req_duration{endpoint:list}   ✓ 'p(95)<300' p(95)=…  ✓ 'p(99)<800'  p(99)=…
    http_req_duration{endpoint:login}  ✓ 'p(95)<600' p(95)=…  ✓ 'p(99)<1500' p(99)=…
    …
    http_req_failed                    ✓ 'rate<0.01' rate=…%
  █ TOTAL RESULTS
    checks_succeeded…: 100.00%  …
    business_errors…: …%  http_req_failed…: …%  http_reqs…: …  …/s
```

> **[ МЕСТО ДЛЯ СКРИНШОТА 1 ]**  
> Как сделать: выполнить: bash project/load-tests/scripts/seed-loadtest.sh; затем k6 run -e BASE_URL=http://82.179.250.71:82 -e PROFILE=smoke project/load-tests/load-test.js; снять окно терминала с блоками THRESHOLDS и TOTAL RESULTS
>
> *Рисунок 1. Вывод k6 после пробного Smoke-прогона на стенде (THRESHOLDS + TOTAL RESULTS)*

> **[ МЕСТО ДЛЯ СКРИНШОТА 2 ]**  
> Как сделать: на свежих данных повторить seed-loadtest.sh и запустить k6 run с PROFILE=load (полный ~8 мин); снять итоговую таблицу метрик
>
> *Рисунок 2. Вывод k6 после Load-прогона (если делался): p95/p99 по группам, RPS, ошибки*

> **[ МЕСТО ДЛЯ СКРИНШОТА 3 ]**  
> Как сделать: node project/load-tests/mock-gateway.js 18010 (нужен express в node_modules), затем k6 run -e BASE_URL=http://127.0.0.1:18010 -e PROFILE=smoke project/load-tests/load-test.js; снять итоговую таблицу метрик
>
> *Рисунок 3. Локальная проверка сценариев на моке (необязательно): smoke на mock-gateway*

## 7. Ограничения

- Сценарии проверены статически (k6 inspect) и на моке; прогон по живому кластеру (Stress/Spike с графиками Grafana, HPA, тюнинг requests/limits) — следующий этап, ЛР8, в ДЗ10 не входит.
- Стол может держать одну подтверждённую бронь (по ТЗ; сейчас в коде проверка занятости отключена TODO). Микс построен на цикле «отмена → создание», чтобы не зависеть от этой проверки.
- Запись отзыва не входит в основной микс (1 отзыв на пользователя и ресторан); она вынесена в load-test-reviews.js и запускается однократно на свежих данных.
- Логин в сценарии всегда успешный; негативные сценарии (401/403, неверный пароль) в нагрузочный микс не включены.
- Цифры latency мока не являются результатами производительности кластера; целевые SLO из раздела 3 проверяются на стенде.

## 8. Вывод

Разработаны сценарии нагрузочного тестирования Restaurant Booking на Grafana k6 2.4.0: взвешенный микс из 8 ключевых эндпоинтов (~80% чтение / ~20% запись и авторизация), профили Smoke, Load (50 RPS), Stress (до 300 RPS) и Spike (скачок до 250 RPS), целевые SLI/SLO/SLA (p95 300/500/600 мс, p99 800/1200/1500 мс, error rate < 1%) и встроенные thresholds в конфиге теста. Сценарии скомпилированы в k6, их валидность подтверждена прогонами на моке gateway. Для пробного прогона на стенде подготовлен скрипт seed-loadtest.sh; скриншот прогона добавляется в раздел 6.3.

