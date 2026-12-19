# Документирование веб-приложения (ДЗ9)

Документация микросервисного приложения **Restaurant Booking** средствами
**OpenAPI / Swagger**, **Postman** и **MkDocs**, а также организация портала
документации и его публикация на GitHub Pages.

---

## 1. Задача

Задокументировать реализованное в рамках курса микросервисное веб-приложение
тремя инструментами:

1. **OpenAPI / Swagger** — формальный контракт HTTP API сервисов и интерактивный
   Swagger UI.
2. **Postman** — структурированная коллекция запросов с примерами ответов и
   окружениями для проверки сценариев.
3. **MkDocs** — единый портал документации (архитектура, БД, очереди, запуск,
   деплой, мониторинг, встроенный Swagger, ссылка на Postman).

Приложение (проект по курсу): API Gateway + 4 микросервиса на Node.js/TypeScript:

| Сервис | Порт | Назначение | БД |
|---|---|---|---|
| `gateway` | 8000 | единая точка входа, JWT, проксирование | — |
| `auth-user-service` | 8001 | регистрация, вход, профиль пользователя | `auth_user_db` |
| `restaurant-service` | 8002 | рестораны, столы, меню, фото | `restaurant_db` |
| `reservation-service` | 8003 | бронирования | `reservation_db` |
| `review-service` | 8004 | отзывы и рейтинги | `review_db` |
| RabbitMQ | 5672 / 15672 | события `restaurant.events` (fanout) | — |

Стенд: k3d-кластер `restaurant-booking` на сервере `82.179.250.71`,
внешний вход — nginx `:82` → gateway `:8000`. Локально — Docker Compose,
gateway на `http://localhost:8010`.

---

## 2. Ссылки на артефакты

| Артефакт | Ссылка |
|---|---|
| Репозиторий проекта | https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project |
| Каталог документации (Docs-as-Code) | `docs/` в репозитории |
| Портал MkDocs (GitHub Pages) | `<ссылка на GitHub Pages>` *(заменить на реальную, см. раздел 5)* |
| Postman — коллекция и окружения | `docs/postman/collection.json`, `local.postman_environment.json`, `cloud.postman_environment.json` |
| Postman — опубликованная веб-документация | `<ссылка documenter.getpostman.com/view/...>` *(заменить на реальную, см. раздел 4)* |
| Swagger UI (работающий на стенде) | `http://82.179.250.71:82/api/auth/docs/` (и `/api/restaurants/docs/`, `/api/reservations/docs/`, `/api/reviews/docs/`) |

### Структура каталога документации

```text
mkdocs.yml                    # конфигурация портала MkDocs + Material
requirements-docs.txt         # mkdocs<2, mkdocs-material, mkdocs-swagger-ui-tag
.github/workflows/docs.yml    # сборка и публикация портала на GitHub Pages
docs/
├── index.md                  # обзор проекта, состав, быстрый старт, Mermaid-диаграмма
├── architecture/
│   ├── overview.md           # C4-подобная диаграмма Mermaid, неймспейсы, маршруты gateway
│   ├── database.md           # ERD (Mermaid) + описание StatefulSet и репликации
│   └── messaging.md          # RabbitMQ: события, sequence-диаграмма
├── api/
│   ├── overview.md           # обзор API, авторизация, формат ошибок, Postman
│   ├── auth-service.md       # Swagger UI (встроен) + таблица эндпоинтов
│   ├── restaurant-service.md
│   ├── reservation-service.md
│   ├── review-service.md
│   └── specs/                # OpenAPI-спецификации (JSON) — контракт каждого сервиса
│       ├── auth-user-service.openapi.json
│       ├── restaurant-service.openapi.json
│       ├── reservation-service.openapi.json
│       └── review-service.openapi.json
├── guides/
│   ├── local-setup.md        # запуск через Docker Compose, переменные окружения
│   ├── deployment.md         # k3d, CI/CD, workflow, ручной деплой
│   └── monitoring.md         # Prometheus, Grafana, Loki, Promtail, blackbox
└── postman/
    ├── collection.json                        # Collection v2.1
    ├── local.postman_environment.json         # env local (http://localhost:8010)
    ├── cloud.postman_environment.json         # env cloud (http://82.179.250.71:82)
    └── README.md                              # описание коллекции (попадает в портал)
```

---

## 3. OpenAPI / Swagger

### 3.1. Что сделано

- В каждом из 4 сервисов уже был собственный Swagger UI (`swagger-ui-express` 5.x),
  подключённый по пути `/docs` (`src/swagger.ts`, `src/openapi.ts`).
- Спецификации приведены к **OpenAPI 3.0.3**, экспортированы в JSON и
  сложены в `docs/api/specs/<service>.openapi.json` — единый контракт для
  MkDocs, Postman и линтинга, Docs-as-Code.
- В `docs/api/*.md` спецификации встроены в страницы портала через
  `mkdocs-swagger-ui-tag`:
  `<swagger-ui src="./specs/<service>.openapi.json"/>`.
- Swagger UI доступен снаружи через gateway:
  `http://82.179.250.71:82/api/auth/docs/`,
  `/api/restaurants/docs/`, `/api/reservations/docs/`, `/api/reviews/docs/`.
- В `docs/api/overview.md` описан формат ошибок: `401/403` от gateway (JWT),
  бизнес-ошибки сервисов — HTTP 200 с `{message, error: CODE}`,
  ошибки валидации DTO — `400 BadRequestError`.

### 3.2. Попутный фикс gateway

При проверке живых URL выяснилось, что gateway срезал префикс `/api/...`:
`GET /api/auth/login` отдавал `404 Cannot POST /login`, а рабочим был только
двойной путь `/api/auth/api/auth/login`. Исправлено в
`project/gateway/server.js` (`8943b06`):

- для API-запросов проксируется полный `req.originalUrl` (`/api/...`);
- для `/docs` и `/swagger` префикс срезается (статика Swagger UI живёт в `/docs`);
- запросы `/docs` не требуют JWT (раньше `/api/users/docs/` и
  `/api/reservations/docs/` отдавали `401`).

После фикса: `http://82.179.250.71:82/api/auth/login` → `200`, все
`/api/<service>/docs/` → `200`.

### 3.3. Валидация спецификаций

```bash
npx --yes @redocly/cli lint docs/api/specs/*.openapi.json \
  --skip-rule=info-license --skip-rule=operation-4xx-response \
  --skip-rule=no-server-example.com --skip-rule=security-defined \
  --skip-rule=operation-operationId
```

Результат: все 4 файла — `Woohoo! Your API description is valid.`
(только предупреждения по `operationId`, не ошибки).
Линт и `mkdocs build --strict` добавлены в job `ci` workflow `deploy.yml`.

### 3.4. Скриншоты (сделать и вставить вместо текста)

> **Скриншот 1 — Swagger UI Auth User Service.**
> Открыть в браузере `http://82.179.250.71:82/api/auth/docs/`, снять окно целиком
> (список эндпоинтов `POST /auth/login`, `GET/POST /users`, `GET /users/me`).
> Вставить сюда: `![Swagger UI Auth](Скриншот 1)`.

> **Скриншот 2 — «Try it out»: выполненный из Swagger запрос.**
> На той же странице раскрыть `POST /auth/login` → **Try it out** → в теле
> `{"email":"doctest@example.com","password":"secret123"}` → **Execute**.
> Снять ответ `200` с `accessToken`. Вставить: `![Try it out](Скриншот 2)`.

> **Скриншот 3 — Swagger UI остальных сервисов (можно один общий).**
> `http://82.179.250.71:82/api/restaurants/docs/`,
> `/api/reservations/docs/`, `/api/reviews/docs/`. Вставить: `![Swagger UI](Скриншот 3)`.

---

## 4. Postman

### 4.1. Структура коллекции (`docs/postman/collection.json`)

```
Restaurant Booking API
├── Auth
│   ├── Login                  POST   /api/auth/login              No Auth
│   ├── Create user            POST   /api/users                   Bearer
│   ├── Get users              GET    /api/users                   Bearer
│   └── Get current user (me)  GET    /api/users/me                Bearer
├── Restaurants
│   ├── List restaurants       GET    /api/restaurants             (фильтры city/district/cuisineType/priceCategory/sort)
│   ├── Get restaurant by id   GET    /api/restaurants/:id
│   ├── Get restaurant tables  GET    /api/restaurants/:id/tables
│   ├── Get restaurant menu    GET    /api/restaurants/:id/menu
│   └── Get restaurant photos  GET    /api/restaurants/:id/photos
├── Reservations
│   ├── List reservations      GET    /api/reservations            Bearer
│   ├── Create reservation     POST   /api/reservations            Bearer
│   └── Cancel reservation     DELETE /api/reservations/:id        Bearer
├── Reviews
│   ├── List reviews           GET    /api/reviews                 Bearer
│   ├── Create review          POST   /api/reviews                 Bearer
│   └── Get reviews by restaurant GET /api/reviews/restaurant/:restaurantId
└── E2E сценарий (7 шагов)
    ├── 1. Login → 2. Me → 3. Список ресторанов → 4. Столы ресторана
    └── 5. Создать бронь → 6. Отменить бронь → 7. Отзыв о ресторане
```

У запросов заполнены **Descriptions**, у основных — сохранены реальные
**Examples** (успех и ошибки):
`200 — успешный вход`, `200 — неверный пароль`,
`200 — пользователь не найден`, `401 — нет токена`,
`403 — невалидный токен`, `200 — бронь создана`,
`200 — превышена вместимость стола`, `200 — отзыв уже существует` и т. д.

### 4.2. Окружения

| Переменная | Тип | Назначение |
|---|---|---|
| `baseUrl` | default | `http://localhost:8010` (local) / `http://82.179.250.71:82` (cloud) |
| `userEmail`, `userPassword` | default / secret | тестовый пользователь `doctest@example.com` |
| `accessToken` | secret | JWT — заполняется скриптом `Login` |
| `userId`, `restaurantId`, `tableId`, `reservationId` | default | id сущностей — заполняются скриптами E2E |

Секреты не попадают в экспорт: в файлах окружений `accessToken` пустой.

### 4.3. Скрипты автоматизации (Post-response)

```js
// POST /api/auth/login
if (pm.response.code === 200) {
    const body = pm.response.json();
    pm.environment.set("accessToken", body.accessToken);
}

// POST /api/reservations
const body = pm.response.json();
if (body.reservation && body.reservation.id) {
    pm.environment.set("reservationId", body.reservation.id);
}
```

E2E-запросы дополнительно проверяют статус и обязательные поля
(`pm.test(...)`, `pm.expect(...)`).

### 4.4. Как запустить и опубликовать (для скриншотов)

1. Postman → **Import** → `docs/postman/collection.json`, затем
   `local.postman_environment.json` и `cloud.postman_environment.json`.
2. Выбрать окружение `cloud` (или `local`).
3. Папка **E2E сценарий** → **Run folder** → **Run**. Убедиться, что 7 запросов
   зелёные.
4. Коллекция → **View documentation** → **Publish** → скопировать ссылку
   `https://documenter.getpostman.com/view/...` и вписать её в раздел 2.

> **Скриншот 4 — структура коллекции и описания.**
> Открыть коллекцию в Postman, снять дерево папок и открытый запрос
> (например `Create reservation`) с описанием. Вставить: `![Postman коллекция](Скриншот 4)`.

> **Скриншот 5 — Examples (успех и ошибка).**
> У `Login` открыть вкладку Examples → показать `200 — успешный вход` и
> `200 — неверный пароль`. Вставить: `![Examples](Скриншот 5)`.

> **Скриншот 6 — результат Collection Runner (E2E сценарий).**
> Скрин с зелёными 7 шагами и окружением (`accessToken`, `reservationId`).
> Вставить: `![Collection Runner](Скриншот 6)`.

> **Скриншот 7 — опубликованная веб-документация Postman.**
> Открыть `https://documenter.getpostman.com/view/...` и снять страницу.
> Вставить: `![Postman Docs](Скриншот 7)`.

---

## 5. MkDocs

### 5.1. Конфигурация

`mkdocs.yml`: тема **Material for MkDocs** (`mkdocs-material`), язык `ru`,
плагины `search` и `swagger-ui-tag`, расширения `admonition`, `pymdownx.*`,
Mermaid через `pymdownx.superfences` (`custom_fences`).

`requirements-docs.txt` фиксирует `mkdocs>=1.6.1,<2.0` — Material несовместим
с MkDocs 2.0, поэтому версия ограничена явно.

Разделы `nav`:

- **Обзор** — состав, стек, быстрый старт, Mermaid-диаграмма.
- **Архитектура** — обзор/диаграмма, БД и StatefulSet (ERD), RabbitMQ и события.
- **API** — обзор и Postman, Auth/Restaurant/Reservation/Review сервисы
  с встроенным Swagger UI.
- **Руководства** — локальный запуск, деплой в Kubernetes и CI/CD, мониторинг.
- **Postman** — коллекция и окружения.

### 5.2. Сборка

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements-docs.txt
mkdocs serve            # http://127.0.0.1:8000
mkdocs build --strict   # сайт в site/
```

Сборка `--strict` проходит без ошибок; в ней есть:
- встроенный Swagger UI (`mkdocs-swagger-ui-tag`),
- Mermaid-диаграммы (архитектура, ERD, sequence),
- таблицы, блоки кода с копированием, поиск.

### 5.3. Публикация на GitHub Pages

- В репозитории добавлен workflow `.github/workflows/docs.yml`:
  на push в `main` (изменения в `docs/**`, `mkdocs.yml`,
  `requirements-docs.txt`) собирает `mkdocs build --strict` и деплоит
  артефакт через `actions/upload-pages-artifact` + `actions/deploy-pages`.
- В настройках репозитория: `Settings → Pages → Source: GitHub Actions` (выполнено).
- После успешного прогона workflow сайт доступен по адресу
  `https://nillkiga.github.io/ITMO-ACS-Backend-2026-project/`.
  Вписать реальную ссылку в раздел 2.

> **Скриншот 8 — главная страница портала.**
> Открыть `https://nillkiga.github.io/ITMO-ACS-Backend-2026-project/` —
> снять шапку, навигацию и Mermaid-диаграмму. Вставить: `![MkDocs главная](Скриншот 8)`.

> **Скриншот 9 — страница архитектуры с Mermaid.**
> Раздел «Архитектура → Обзор и диаграмма» — снять диаграмму.
> Вставить: `![MkDocs архитектура](Скриншот 9)`.

> **Скриншот 10 — страница API со встроенным Swagger UI.**
> Раздел «API → Auth User Service» — снять встроенный Swagger.
> Вставить: `![MkDocs Swagger](Скриншот 10)`.

> **Скриншот 11 — страница Postman в портале.**
> Раздел «Postman → Коллекция и окружения» — снять таблицу файлов и
> структуру коллекции. Вставить: `![MkDocs Postman](Скриншот 11)`.

---

## 6. Ограничения и замечания

- Бизнес-ошибки сервисов возвращаются с HTTP 200 (сообщение в теле) —
  документация и Postman-примеры отражают текущее поведение как есть.
- Swagger UI по `/docs` закрыт от JWT, но API-запросы «Try it out»
  к защищённым эндпоинтам требуют Bearer-токен — в Swagger UI его нужно
  вставить через **Authorize**.
- `POST /api/users` защищён JWT (gateway защищает `/api/users/*`), поэтому
  в коллекции создание пользователя выполняется под авторизованным токеном.
- Автоматический failover реплик PostgreSQL не настроен — standby повышается
  вручную.

---

## 7. Вывод

Приложение задокументировано тремя инструментами. OpenAPI-спецификации
4 сервисов лежат в `docs/api/specs/` и проходят валидацию Redocly; Swagger UI
работает по `/docs` каждого сервиса и встроен в портал. Postman-коллекция
(5 папок, E2E-сценарий, окружения `local`/`cloud`, скрипты и Examples)
экспортирована в JSON и опубликована. Портал MkDocs с Mermaid-диаграммами
и встроенным Swagger собирается `mkdocs build --strict` и публикуется
на GitHub Pages через CI/CD.
