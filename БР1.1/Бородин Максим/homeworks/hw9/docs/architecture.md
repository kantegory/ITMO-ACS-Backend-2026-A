# Архитектура

Клиент обращается только к `api-gateway`. В Docker Compose шлюз слушает `127.0.0.1:8080`, остальные контейнеры доступны внутри сети `backend`.

```mermaid
flowchart LR
  C[Клиент] --> G[api-gateway]
  G --> A[auth-service]
  G --> R[restaurant-service]
  G --> B[booking-service]
  B -->|HTTP /internal| R
  A --> AD[(auth_db)]
  R --> RD[(restaurant_db)]
  B --> BD[(booking_db)]
  B -->|bookings| K[Kafka]
  K --> N[notification-service]
```

| Сервис | Порт | Ответственность |
|---|---|---|
| `api-gateway` | 8080 | Маршрутизация, проверка JWT и ролей, Swagger UI |
| `auth-service` | 8081 | Регистрация, вход, выдача JWT на 24 часа, профиль |
| `restaurant-service` | 8082 | Каталог, меню, отзывы, создание ресторанов и столиков |
| `booking-service` | 8083 | Доступность столиков, история, создание и отмена брони |
| `notification-service` | 8084 | Обработка событий Kafka и запись уведомлений в лог. По HTTP доступны только технические маршруты |

## Как проходит бронирование

1. Шлюз проверяет Bearer JWT и роль `user`. Он передаёт сервису `X-User-ID` и `X-User-Role`. Внутренние сервисы доверяют этим заголовкам, поэтому их порты должны оставаться закрытыми извне.
2. При поиске столиков `booking-service` запрашивает `GET /internal/restaurants/{id}/tables`. Он фильтрует список по вместимости и проверяет пересечения с бронями в своей базе.
3. При создании брони `GET /internal/tables/{id}` проверяет конкретный столик. Если столик уже занят, клиент получает `409 TABLE_ALREADY_BOOKED`.
4. После записи в PostgreSQL сервис отправляет [событие в Kafka](data.md). Уведомление обрабатывается отдельно.

## Конфигурация

| Переменные | Где нужны |
|---|---|
| `SERVER_HOST`, `SERVER_PORT` | HTTP-сервер каждого процесса |
| `AUTH_SERVICE_URL`, `RESTAURANT_SERVICE_URL`, `BOOKING_SERVICE_URL` | Адреса сервисов для шлюза. Сервису бронирований также нужен адрес ресторана |
| `JWT_SECRET` | Одинаковое значение у шлюза и сервиса авторизации |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSLMODE`, `DB_SSLROOTCERT` | Подключение трёх сервисов к своим базам |
| `KAFKA_BROKERS`, `KAFKA_TOPIC` | Издатель и получатель событий |
| `KAFKA_USERNAME`, `KAFKA_PASSWORD`, `KAFKA_CA_FILE` | При подключении к облачной Kafka задаются все три параметра |
| `KAFKA_GROUP_ID` | Группа получателей уведомлений |
| `SWAGGER_DIR` | Каталог Swagger UI внутри шлюза, по умолчанию `/app/swagger` |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | Необязательная отправка ошибок в Sentry |

Настройки по умолчанию рассчитаны на локальный запуск. В облаке передайте отдельные пароли и ключ JWT через секреты окружения.
