# Сервисы и взаимодействие

Пять Go-микросервисов с подходом *database-per-service*. Единственная точка входа —
`api-gateway`: REST-запросы к пользователям и чатам он проксирует по HTTP, к объектам и
бронированиям — переводит в gRPC (grpc-gateway).

```mermaid
flowchart LR
  client([Клиент]) -->|HTTPS| ingress[Ingress / nginx]
  ingress --> gw[api-gateway<br/>:8080]
  gw -->|HTTP| user[user-service<br/>:8081]
  gw -->|HTTP| chat[chat-service<br/>:8084]
  gw -->|gRPC| prop[property-service<br/>:9082]
  gw -->|gRPC| book[booking-service<br/>:9083]
  book -->|gRPC: проверка объекта и цены| prop
  book -->|publish booking.*| mq[(RabbitMQ<br/>booking_events)]
  mq -->|consume| prop
  user --- udb[(user_db)]
  prop --- pdb[(property_db)]
  book --- bdb[(booking_db)]
  chat --- cdb[(chat_db)]
```

| Сервис | Порты | БД | Ответственность |
|---|---|---|---|
| `api-gateway` | HTTP 8080 | — | маршрутизация, перевод REST → gRPC, Swagger UI |
| `user-service` | HTTP 8081 | `user_db` | регистрация, вход, профиль, выпуск JWT |
| `property-service` | HTTP 8082 (health), gRPC 9082 | `property_db` | объявления, фото, удобства, избранное; потребитель событий бронирования |
| `booking-service` | HTTP 8083 (health), gRPC 9083 | `booking_db` | бронирования, отзывы, платежи; публикация событий |
| `chat-service` | HTTP 8084 | `chat_db` | чаты и сообщения |

Аутентификация: `user-service` выпускает JWT (HS256, claim `user_id`), остальные сервисы
проверяют подпись тем же секретом (`JWT_SECRET`), отдельного запроса к `user-service` не нужно.

## Сценарий: бронирование объекта

```mermaid
sequenceDiagram
  autonumber
  actor U as Арендатор
  participant GW as api-gateway
  participant B as booking-service
  participant P as property-service
  participant MQ as RabbitMQ
  U->>GW: POST /api/v1/bookings (Bearer JWT)
  GW->>B: gRPC CreateBooking
  B->>B: проверка JWT, дат (end > start)
  B->>P: gRPC GetPropertyInternal(property_id)
  P-->>B: цена за ночь, max_guests, владелец
  B->>B: проверка пересечения дат (HasOverlap)
  B->>B: INSERT booking (status=pending, price_total)
  B-)MQ: booking.created
  B-->>GW: Booking
  GW-->>U: 201 Created
  MQ-)P: booking.created → обработка в property-service
```

## Переменные окружения

| Переменная | Сервисы | Назначение |
|---|---|---|
| `WEB_PORT`, `GRPC_PORT` | все | порты HTTP и gRPC |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSLMODE` | user, property, booking, chat | подключение к своей БД |
| `JWT_SECRET` | user, property, booking, chat | подпись и проверка токенов |
| `RABBITMQ_URL` | property, booking | брокер сообщений |
| `PROPERTY_SERVICE_URL` | booking | gRPC-адрес property-service |
| `USER_SERVICE_URL`, `CHAT_SERVICE_URL`, `PROPERTY_SERVICE_GRPC_URL`, `BOOKING_SERVICE_GRPC_URL` | api-gateway | адреса сервисов |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | все | отправка ошибок в Sentry |
