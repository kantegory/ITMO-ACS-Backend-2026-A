# Архитектура и данные

Пользователь обращается к nginx на облачной ВМ. nginx передаёт HTTP-запросы в API Gateway, который выбирает нужный сервис. В Kubernetes приложение работает в пространстве `restaurant`.

```mermaid
flowchart LR
    Client["Клиент"] --> Nginx["nginx :80"]
    Nginx --> Gateway["API Gateway :3010"]
    Gateway --> Auth["Auth :3001"]
    Gateway --> Catalog["Restaurant :3002"]
    Gateway --> Booking["Reservation :3003"]
    Auth --> AuthDB[("auth")]
    Catalog --> CatalogDB[("restaurant")]
    Booking --> BookingDB[("reservation")]
    Booking -->|запрос на бронь| MQ["RabbitMQ"]
    MQ -->|проверка ресторана| Catalog
    Catalog -->|результат проверки| MQ
    MQ -->|результат| Booking
    MQ -->|завершённое бронирование| Auth
```

## Базы данных

| База | Данные |
|---|---|
| `auth` | Пользователи, email и хеши паролей |
| `restaurant` | Рестораны, блюда, фотографии и отзывы |
| `reservation` | Брони, дата и время, количество гостей, статус |

```mermaid
erDiagram
    RESTAURANT ||--o{ MENU_ITEM : contains
    RESTAURANT ||--o{ RESTAURANT_PHOTO : has
    RESTAURANT ||--o{ REVIEW : receives
```

В таблице бронирований хранятся `UserId` и `RestaurantId`. Они ссылаются на записи в других базах на уровне приложения. Основной PostgreSQL и асинхронная реплика размещены на одной ВМ на отдельных томах.

## Очереди RabbitMQ

| Очередь | Кто отправляет | Кто читает | Что передаётся |
|---|---|---|---|
| `reservations` | Reservation | Restaurant | Запрос на проверку ресторана |
| `reservations.validated` | Restaurant | Reservation | Ресторан найден, можно сохранить бронь |
| `reservations.failed` | Restaurant | Reservation | Причина отказа |
| `reservations.completed` | Reservation | Auth | Информация о сохранённой брони |

Ответы на запросы сопоставляются по `correlationId`.