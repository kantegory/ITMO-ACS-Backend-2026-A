# Reservation Service

Бронирование столов. Порт `8003`, БД `reservation_db`.
Swagger UI: `http://82.179.250.71:82/api/reservations/docs/` (или локально `http://localhost:8003/docs/`).

<swagger-ui src="./specs/reservation-service.openapi.json"/>

## Эндпоинты

| Метод | Путь | Auth | Описание |
|---|---|---|---|
| GET | `/api/reservations` | JWT | Список броней |
| POST | `/api/reservations` | JWT | Создать бронь |
| DELETE | `/api/reservations/:id` | JWT | Отменить бронь (статус → `cancelled`) |
| GET | `/internal/v1/users/:userId/reservations` | — | Брони пользователя |
| GET | `/internal/v1/tables/:tableId/reservations` | — | Брони стола |

## Логика создания брони

1. Проверка пользователя: `GET auth-user-service/internal/v1/users/:id/exists`
   → иначе `{"error":"USER_NOT_FOUND"}`.
2. Проверка стола: `GET restaurant-service/internal/v1/tables/:id/validate`
   → иначе `{"error":"TABLE_NOT_FOUND"}`.
3. `guestsCount > capacity` → `{"error":"TABLE_CAPACITY_EXCEEDED"}`.
4. `!isAvailable` → `{"error":"TABLE_BUSY"}`.
5. Сохранение со статусом `confirmed`, публикация `reservation.created` в RabbitMQ.

## Пример

```bash
curl -X POST http://82.179.250.71:82/api/reservations \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"userId":1,"tableId":1,"reservationDate":"2026-12-22","startTime":"18:00","endTime":"20:00","guestsCount":2}'
```
