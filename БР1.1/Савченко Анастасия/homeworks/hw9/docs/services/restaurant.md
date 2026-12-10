# Restaurant Service

Всё, что относится к самому ресторану: карточка, кухни, меню, столики, фотографии. Токен не нужен ни для чтения, ни, честно говоря, для записи. Об этом в [ограничениях](../limitations.md).

| | |
|---|---|
| Порт | 8002 |
| База | `restaurant_db`: `restaurants`, `cuisines`, `restaurant_cuisines`, `tables`, `menu_items`, `restaurant_photos` |
| Переменные | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME` |
| Спецификация | `labs/lab4/api-gateway/openapi/restaurant.yaml` |

Поиск `GET /api/v1/restaurants` собирает запрос через TypeORM QueryBuilder: фильтры складываются через И, `cuisine_name` и `search` ищут по подстроке без учёта регистра (`ILIKE`). Пагинация через `page` и `limit`, по умолчанию 10 на страницу.

Ещё одна мелочь, которая сначала сбивает с толку: в меню API отдаёт `dish_name` и `price`, а в списке блюд видны поля как в таблице, `item_name` и `cost`. Так исторически сложилось. В спецификации описаны обе формы, чтобы клиент не гадал.

## Внутренние эндпоинты

| Путь | Кто вызывает |
|---|---|
| `GET /api/internal/restaurants/{id}/exists` | booking-service перед бронью и отзывом |
| `GET /api/internal/tables/{id}/exists?restaurant_id=` | booking-service перед бронью |

## Контракт

Здесь спецификация для чтения. Запросы отсюда уйдут на github.io и вернут ошибку, поэтому для «Try it out» откройте `/api-docs` на запущенном шлюзе.

<swagger-ui src="../api/restaurant.yaml"/>
