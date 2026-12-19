# RabbitMQ и события

Обмен событиями через RabbitMQ: exchange **`restaurant.events`** типа `fanout`
(durable). Сообщение получают все подписанные сервисы.

## Кто публикует

| Сервис | Событие | Данные |
|---|---|---|
| `reservation-service` | `reservation.created` | `reservationId, tableId, reservationDate, startTime, endTime` |
| `reservation-service` | `reservation.cancelled` | `reservationId, tableId, reservationDate, startTime, endTime` |
| `review-service` | `review.created` | `restaurantId, newRating, reviewsCount` |

## Кто подписан

| Сервис | Реакция |
|---|---|
| `restaurant-service` | `subscribeToEvents(handleEvent)` — логирует события (`review.created`, `reservation.created`, `reservation.cancelled`); отметки на столе — TODO |

```mermaid
sequenceDiagram
    participant C as Клиент
    participant Resv as reservation-service
    participant Rev as review-service
    participant MQ as RabbitMQ (restaurant.events)
    participant Rest as restaurant-service

    C->>Resv: POST /api/reservations
    Resv->>Resv: INSERT reservation (status=confirmed)
    Resv->>MQ: publish reservation.created
    MQ-->>Rest: reservation.created (fanout)
    Rest->>Rest: log (TODO: обновить статус стола)

    C->>Rev: POST /api/reviews
    Rev->>Rev: INSERT review + пересчёт среднего рейтинга
    Rev->>MQ: publish review.created
    MQ-->>Rest: review.created (fanout)
    Rest->>Rest: log (TODO: обновить рейтинг)
```

## Надёжность

- Подключение с ретраями (`MAX_RETRIES = 10`, `RETRY_DELAY = 3s`), переподключение при разрыве.
- RabbitMQ в k8s — StatefulSet `rabbitmq` с PVC `rabbitmq-data` в `restaurant-data`.
- В Docker Compose — сервис `rabbitmq` (`rabbitmq:3-management-alpine`), UI на `15672`.
