# OpenAPI / Swagger

Публичное API описано спецификацией **OpenAPI 3.0** — по файлу на каждый сервис и общий файл
для API Gateway, через который ходят клиенты:

| Файл | Что описывает |
|---|---|
| [`openapi/rental-api.yaml`](openapi/rental-api.yaml) | всё публичное API через api-gateway (`/api/v1/...`) |
| [`openapi/user-service.yaml`](openapi/user-service.yaml) | регистрация, вход, профиль |
| [`openapi/property-service.yaml`](openapi/property-service.yaml) | объявления, избранное |
| [`openapi/booking-service.yaml`](openapi/booking-service.yaml) | бронирования, отзывы |
| [`openapi/chat-service.yaml`](openapi/chat-service.yaml) | чаты и сообщения |

Общие соглашения:

- аутентификация — `Authorization: Bearer <JWT>` (схема `BearerAuth`), токен выдаёт `POST /auth/login`;
- единый формат ошибки — объект `Error` (`code` — HTTP-код, `message` — описание, `details` — подробности при наличии);
- у основных операций есть `example` запроса и ответа, снятые с работающего стенда.

Спецификации проверяются линтером: `npx @redocly/cli lint docs/openapi/*.yaml`.

Тот же Swagger UI отдаёт сам api-gateway по адресу `/api-docs` (спецификация — `/openapi.yaml`).

## Публичное API (api-gateway)

<swagger-ui src="openapi/rental-api.yaml"/>
