# API: обзор и Postman

## Точка входа

Все запросы идут через **gateway**:

| Окружение | baseUrl |
|---|---|
| Локально (Docker Compose) | `http://localhost:8010` |
| Стенд (k3d + nginx :82) | `http://82.179.250.71:82` |

Gateway проверяет JWT на защищённых маршрутах и проксирует запрос в нужный сервис.
Swagger UI каждого сервиса доступен через gateway по пути `<префикс>/docs/`
(например `/api/auth/docs/`, `/api/restaurants/docs/`).

## Авторизация

```
POST /api/auth/login  →  { "accessToken": "<JWT>" }
Authorization: Bearer <JWT>
```

Внутренние вызовы между сервисами защищены заголовком `X-Internal-Token`.

## Сервисы

| Сервис | Префикс | Swagger UI | Спецификация |
|---|---|---|---|
| Auth User Service | `/api/auth`, `/api/users` | `/api/auth/docs/` | [auth-service.md](./auth-service.md) |
| Restaurant Service | `/api/restaurants` | `/api/restaurants/docs/` | [restaurant-service.md](./restaurant-service.md) |
| Reservation Service | `/api/reservations` | `/api/reservations/docs/` | [reservation-service.md](./reservation-service.md) |
| Review Service | `/api/reviews` | `/api/reviews/docs/` | [review-service.md](./review-service.md) |

## Postman

| Файл | Описание |
|---|---|
| [collection.json](../postman/collection.json) | Коллекция: Auth, Restaurants, Reservations, Reviews, E2E сценарий |
| [local.postman_environment.json](../postman/local.postman_environment.json) | Окружение `local` (`http://localhost:8010`) |
| [cloud.postman_environment.json](../postman/cloud.postman_environment.json) | Окружение `cloud` (`http://82.179.250.71:82`) |

Подробнее: [Postman](./../postman/README.md).

### Публикация веб-документации

Postman → коллекция → **View documentation** → **Publish** → ссылка
`https://documenter.getpostman.com/view/<id>`. Вставить сюда:

> **Опубликованная документация Postman:** `<ссылка>` *(заменить на реальную)*

## Формат ошибок

- Gateway (JWT): `401 {"message":"Unauthorized: no token provided"}`,
  `403 {"message":"Forbidden: invalid token"}`, `503 {"message":"Service unavailable",…}`.
- Бизнес-ошибки сервисов: HTTP 200 + `{ "message": "...", "error": "CODE" }`
  (например `TABLE_CAPACITY_EXCEEDED`, `REVIEW_ALREADY_EXISTS`, `USER_NOT_FOUND`).
- Валидация DTO (`routing-controllers`): `400 BadRequestError`.
