# Restaurant Booking API (Postman)

Коллекция и окружения для тестирования API проекта **Restaurant Booking**.
Экспортированы в JSON (Collection v2.1) — Docs-as-Code, можно импортировать
в Postman или прогонять через `newman`.

## Файлы

| Файл | Назначение |
|---|---|
| `collection.json` | Коллекция запросов: Auth, Restaurants, Reservations, Reviews, E2E сценарий |
| `local.postman_environment.json` | Окружение `local`: `baseUrl = http://localhost:8010` (Docker Compose) |
| `cloud.postman_environment.json` | Окружение `cloud`: `baseUrl = http://82.179.250.71:82` (k3d-кластер) |

## Импорт

1. Открыть Postman → **Import** → выбрать `collection.json` и оба файла окружений.
2. В правом верхнем углу выбрать окружение `local` или `cloud`.
3. Открыть коллекцию **Restaurant Booking API**.

## Переменные окружения

| Переменная | Тип | Описание |
|---|---|---|
| `baseUrl` | default | Адрес gateway |
| `userEmail` | default | Email тестового пользователя |
| `userPassword` | secret | Пароль тестового пользователя |
| `accessToken` | secret | JWT; заполняется скриптом `Login` |
| `userId` | default | id пользователя; заполняется `Me` / `Create user` |
| `restaurantId` | default | id ресторана; берётся из `List restaurants` / вручную `1` |
| `tableId` | default | id стола; берётся из `Get restaurant tables` |
| `reservationId` | default | id брони; заполняется `Create reservation` |

Секреты (`userPassword`, `accessToken`) — тип `secret`: значение не попадает
в экспорт и лог консоли. В файлах окружений `accessToken` пустой.

## Скрипты автоматизации (Post-response)

Все скрипты лежат в `event` → `test` у запросов:

- `POST /api/auth/login` → `pm.environment.set('accessToken', body.accessToken)`
- `GET /api/users/me` → `pm.environment.set('userId', body.id)`
- `POST /api/users` → `pm.environment.set('userId', body.id)`
- `GET /api/restaurants/:id/tables` → `pm.environment.set('tableId', list[0].id)`
- `POST /api/reservations` → `pm.environment.set('reservationId', body.reservation.id)`
- E2E-запросы дополнительно проверяют статус и поля (`pm.test`, `pm.expect`)

## Структура коллекции

```
Restaurant Booking API
├── Auth
│   ├── Login                 POST /api/auth/login            (No Auth)
│   ├── Create user           POST /api/users                (Bearer)
│   ├── Get users             GET  /api/users                (Bearer)
│   └── Get current user (me) GET  /api/users/me             (Bearer)
├── Restaurants
│   ├── List restaurants      GET  /api/restaurants          (No Auth, фильтры query)
│   ├── Get restaurant by id  GET  /api/restaurants/:id
│   ├── Get restaurant tables GET  /api/restaurants/:id/tables
│   ├── Get restaurant menu   GET  /api/restaurants/:id/menu
│   └── Get restaurant photos GET  /api/restaurants/:id/photos
├── Reservations
│   ├── List reservations     GET    /api/reservations        (Bearer)
│   ├── Create reservation    POST   /api/reservations        (Bearer)
│   └── Cancel reservation    DELETE /api/reservations/:id    (Bearer)
├── Reviews
│   ├── List reviews          GET  /api/reviews               (Bearer)
│   ├── Create review         POST /api/reviews               (Bearer)
│   └── Get reviews by restaurant GET /api/reviews/restaurant/:restaurantId
└── E2E сценарий
    ├── 1. Login
    ├── 2. Me
    ├── 3. Список ресторанов
    ├── 4. Столы ресторана
    ├── 5. Создать бронь
    ├── 6. Отменить бронь
    └── 7. Отзыв о ресторане
```

## Examples (сохранённые ответы)

У основных запросов сохранены реальные ответы в разделе **Examples**:

- **Успех:** `200 — успешный вход`, `200 — ресторан`, `200 — бронь создана` и т.д.
- **Ошибки:**
  - `200 — неверный пароль (сообщение в теле)` и `200 — пользователь не найден` —
    сервис возвращает бизнес-ошибки в теле с HTTP 200;
  - `401 — нет токена`, `403 — невалидный токен` — ошибки gateway (JWT);
  - `200 — превышена вместимость стола`, `200 — отзыв уже существует` —
    бизнес-ошибки reservation/review-сервисов.

## Запуск E2E-сценария

1. Выбрать окружение `local` или `cloud`.
2. Открыть папку **E2E сценарий** → **Run folder** (Collection Runner).
3. **Run**: прогонятся 7 запросов, переменные `accessToken`, `userId`,
   `restaurantId`, `tableId`, `reservationId` подставятся автоматически.
   Повторный запуск безопасен: при существующем отзыве шаг 7 не падает
   (`REVIEW_ALREADY_EXISTS`).

Через CLI (newman):

```bash
npx newman run docs/postman/collection.json \
  -e docs/postman/cloud.postman_environment.json \
  --folder "E2E сценарий"
```

## Публикация веб-документации

Postman → коллекция → **View documentation** → **Publish**.
Получится ссылка вида `https://documenter.getpostman.com/view/<id>` —
её нужно вставить в отчёт ДЗ9 и на страницу портала MkDocs
(`docs/api/overview.md`).

## Тестовые данные

Созданы через API на стенде (и сбоку видны в Examples):

- пользователь `doctest@example.com` / `secret123` (id=1), `doctest2@example.com` (id=2)
- ресторан «Doc Bistro» (id=1), стол A1 (id=1, capacity=4), блюдо Pasta Carbonara
- бронь id=1 (cancelled), id=2 (confirmed)
- отзыв id=1 (rating=5)

## Примечание про gateway

`POST /api/users` и `GET /api/users` требуют JWT (gateway защищает
`/api/users/*`, включая сам `/api/users`) — т.е. нового пользователя
создаёт уже авторизованный. В коллекции это отражено в запросе **Create user**.
