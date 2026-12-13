# Очереди и события

Межсервисное асинхронное взаимодействие — через RabbitMQ.

| Параметр | Значение |
|---|---|
| Exchange | `booking_events`, тип `fanout`, durable |
| Издатель | `booking-service` |
| Очередь | `property_booking_events` (durable), привязана к `booking_events` |
| Потребитель | `property-service` |
| Формат | JSON, `Content-Type: application/json` |

`fanout` выбран, чтобы новые потребители (например, будущий сервис уведомлений) подключались
своей очередью без изменений в `booking-service`.

## События

| `event_type` | Когда публикуется |
|---|---|
| `booking.created` | создано новое бронирование (`POST /bookings`) |
| `booking.status_changed` | владелец или арендатор сменил статус (`PATCH /bookings/{id}`) |

```json
{
  "event_type": "booking.created",
  "booking_id": "7f1c2b8e-4c5d-4e8a-9a51-2b6d1f0c9e11",
  "property_id": "37fb7e7c-62d5-452e-a430-a900a2c1b25f",
  "tenant_id": "4b5f6006-6cab-4ad8-8295-3eee51374a3d",
  "status": "pending",
  "price_total": 13500
}
```

Если брокер недоступен при старте, сервисы продолжают работу без событий (пишут предупреждение
в лог) — бронирование не блокируется отказом RabbitMQ.
