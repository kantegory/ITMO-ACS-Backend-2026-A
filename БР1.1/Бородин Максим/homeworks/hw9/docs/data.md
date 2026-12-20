# Базы данных и Kafka

## Схема PostgreSQL

Каждый сервис работает со своей базой. Сплошные линии обозначают внешние ключи в `restaurant_db`. Пунктирные связи между базами задаются идентификаторами UUID без общих внешних ключей.

```mermaid
erDiagram
  users ||..o{ bookings : user_id
  users ||..o{ reviews : user_id
  restaurants ||--o{ reviews : restaurant_id
  restaurants ||--o{ tables : restaurant_id
  restaurants ||--o{ menu_items : restaurant_id
  restaurants ||--o{ restaurant_photos : restaurant_id
  tables ||..o{ bookings : table_id
```

| База | Таблица | Основные поля и ограничения |
|---|---|---|
| `auth_db` | `users` | Уникальный `email`, `password_hash`, `role` со значением `user` или `admin` |
| `restaurant_db` | `restaurants` | `name`, `description`, `cuisine_type`, `location`, `price_range` от 1 до 3 |
| `restaurant_db` | `tables` | Номер `table_number` уникален для ресторана, вместимость `capacity` положительная |
| `restaurant_db` | `restaurant_photos` | `restaurant_id` и `photo_url` |
| `restaurant_db` | `menu_items` | `restaurant_id`, `name`, `description`, `price`, `category` |
| `restaurant_db` | `reviews` | Один отзыв на пару `user_id` и `restaurant_id`, оценка `rating` от 1 до 5 и `comment` |
| `booking_db` | `bookings` | `user_id`, `table_id`, `booked_date`, `time_from`, `time_to`, `guests_count`, `status` |

Новая бронь получает статус `pending`. В БД также допустимы `confirmed` и `cancelled`. Проверка занятости пропускает отменённые брони. Время окончания одного интервала может совпадать с началом следующего. Проверка пересечения и вставка выполняются отдельными запросами, поэтому параллельное бронирование одного интервала требует отдельной проверки.

## События бронирования

В Docker Compose брокер Redpanda доступен по протоколу Kafka на `kafka:9092`. В топике `bookings` ключ сообщения равен имени события. Группа `notification-service` читает JSON и пишет в лог `NOTIFICATION`, раздел и смещение сообщения.

### Создание

```json
{
  "event": "booking.created",
  "booking_id": "b94d3419-7928-4c6b-950f-60b9309b01b7",
  "user_id": "e20b0431-7691-4a7d-87e3-9a00c7771028",
  "table_id": "f91dd47b-8b9d-4972-82a8-e31069ebb50e",
  "booked_date": "2026-12-21"
}
```

### Отмена

```json
{
  "event": "booking.cancelled",
  "booking_id": "b94d3419-7928-4c6b-950f-60b9309b01b7"
}
```

Публикация синхронная, с тайм-аутом 5 секунд. При сбое отправки запись в базе остаётся. Успешный HTTP-ответ сам по себе не подтверждает доставку. Сверьте `booking_id` в логах обоих сервисов.
