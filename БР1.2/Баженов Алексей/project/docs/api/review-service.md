# Review Service

Отзывы и рейтинги ресторанов. Порт `8004`, БД `review_db`.
Swagger UI: `http://82.179.250.71:82/api/reviews/docs/` (или локально `http://localhost:8004/docs/`).

<swagger-ui src="./specs/review-service.openapi.json"/>

## Эндпоинты

| Метод | Путь | Auth | Описание |
|---|---|---|---|
| GET | `/api/reviews` | JWT | Все отзывы |
| POST | `/api/reviews` | JWT | Создать отзыв |
| GET | `/api/reviews/restaurant/:restaurantId` | — | Отзывы ресторана + `averageRating`, `totalReviews` |
| GET | `/api/reviews/user/:userId` | — | Отзывы пользователя |
| GET | `/internal/v1/restaurants/:restaurantId/stats` | `X-Internal-Token` | Статистика отзывов ресторана |

## Логика создания отзыва

- `rating` вне 1..5 → `{"error":"INVALID_RATING"}`.
- Повторный отзыв пользователя на ресторан → `{"error":"REVIEW_ALREADY_EXISTS"}`.
- Сохранение, пересчёт среднего рейтинга, публикация `review.created`,
  вызов `restaurant-service/internal/v1/restaurants/:id/update-rating`.

## Пример

```bash
curl -X POST http://82.179.250.71:82/api/reviews \
  -H "Content-Type: application/json" -H "Authorization: Bearer $TOKEN" \
  -d '{"userId":1,"restaurantId":1,"rating":5,"comment":"Great place!"}'
```
