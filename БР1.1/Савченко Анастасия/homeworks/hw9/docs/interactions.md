# Взаимодействие сервисов

Брокера сообщений в проекте нет. Ни Kafka, ни RabbitMQ: сервисы разговаривают обычным HTTP через внутренние эндпоинты `/api/internal/*`. Для учебного масштаба этого хватает. Минусы тоже понятны, о них ниже.

## Кто кого вызывает

| Откуда | Куда | Зачем |
|---|---|---|
| booking | restaurant `GET /api/internal/restaurants/{id}/exists` | перед бронью и перед отзывом |
| booking | restaurant `GET /api/internal/tables/{id}/exists?restaurant_id=` | столик существует и принадлежит ресторану |

Ещё два внутренних эндпоинта уже есть, но пока никем не вызываются:

- `auth GET /api/internal/users/{id}/exists`: функция-клиент в booking написана, но в создании брони не используется. Пользователя и так подтверждает подпись токена.
- `booking GET /api/internal/restaurants/{id}/stats` считает средний рейтинг. Restaurant-service его не спрашивает, поэтому в каталоге `rating_avg` всегда 0.

## Создание брони по шагам

```mermaid
sequenceDiagram
    autonumber
    participant C as Клиент
    participant G as api-gateway
    participant B as booking-service
    participant R as restaurant-service
    participant DB as booking_db
    C->>G: POST /api/v1/reservations
    G->>B: проксирует
    B->>R: /internal/restaurants/1/exists
    R-->>B: exists: true
    B->>R: /internal/tables/2/exists?restaurant_id=1
    R-->>B: exists: true
    B->>DB: есть ли пересекающаяся активная бронь?
    alt пересечение есть
        B-->>C: 409 CONFLICT
    else свободно
        B->>DB: INSERT, state = pending
        B-->>C: 201 Created
    end
```

## Если сосед не отвечает

Каждый внутренний вызов идёт с `AbortSignal.timeout(3000)`. Не успел за 3 секунды, значит клиент получает `503 SERVICE_UNAVAILABLE`, а не висит до таймаута браузера. Повторов и circuit breaker нет. Ради одной проверки «есть ли столик» это показалось лишним.

!!! warning "Слабое место"
    Restaurant-service лёг, и бронировать нельзя совсем. С очередью бронь можно было бы принять и проверить потом.
    Но тогда пришлось бы объяснять пользователю, почему его подтверждённая бронь через минуту
    вдруг отменилась. Пока синхронно, и это осознанный выбор.
