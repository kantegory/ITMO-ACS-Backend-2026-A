# Restaurant Service

Каталог ресторанов: рестораны, столы, меню, фото. Порт `8002`, БД `restaurant_db`.
Swagger UI: `http://82.179.250.71:82/api/restaurants/docs/` (или локально `http://localhost:8002/docs/`).

<swagger-ui src="./specs/restaurant-service.openapi.json"/>

## Эндпоинты

| Метод | Путь | Auth | Описание |
|---|---|---|---|
| GET | `/api/restaurants` | — | Список; фильтры `city`, `district`, `cuisineType`, `priceCategory`; `sort=price_asc\|price_desc` |
| GET | `/api/restaurants/:id` | — | Ресторан по id (несуществующий → `204`) |
| POST | `/api/restaurants` | Internal | Создать ресторан |
| GET | `/api/restaurants/:restaurantId/tables` | — | Столы ресторана |
| POST | `/api/restaurants/:restaurantId/tables` | Internal | Создать стол |
| GET | `/api/restaurants/:restaurantId/menu` | — | Меню |
| POST | `/api/restaurants/:restaurantId/menu` | Internal | Добавить блюдо |
| GET | `/api/restaurants/:restaurantId/photos` | — | Фото |
| POST | `/api/restaurants/:restaurantId/photos` | Internal | Добавить фото |
| GET | `/api/restaurants/:restaurantId/reviews` | — | Отзывы (проксируется в review-service) |
| GET | `/internal/v1/tables/:tableId/validate` | `X-Internal-Token` | Проверка стола для reservation-service |
| POST | `/internal/v1/restaurants/:restaurantId/update-rating` | `X-Internal-Token` | Обновление рейтинга (для review-service) |

**Internal** = запрос проходит только с заголовком `X-Internal-Token`
(через gateway напрямую недоступно: gateway не пробрасывает этот токен).

## Пример

```bash
curl "http://82.179.250.71:82/api/restaurants?city=Saint%20Petersburg&sort=price_asc"
curl http://82.179.250.71:82/api/restaurants/1/tables
```
