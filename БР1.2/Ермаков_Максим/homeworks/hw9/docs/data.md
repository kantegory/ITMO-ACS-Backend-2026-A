# Данные и события

PostgreSQL хранит пять логических баз. Каждый сервис использует свою базу и хранит UUID для ссылок на объекты соседних сервисов.

| База | Что хранится | Связи внутри базы |
| --- | --- | --- |
| `identity_db` | Пользователи, роли, хеши паролей | Пользователь имеет уникальные email и телефон |
| `catalog_db` | Рестораны, адреса, кухни, фото, средний рейтинг и число отзывов | Адрес → рестораны, ресторан → фото, рестораны ↔ кухни |
| `menu_db` | Категории меню и блюда | Категория → блюда |
| `reservation_db` | Столы и бронирования | Стол → бронирования |
| `review_db` | Оценки и комментарии | Один отзыв на пару `restaurantId`, `userId` по правилам API |

```mermaid
flowchart LR
    subgraph catalog["catalog_db"]
        l["Адрес"] -->|"1 : N"| r["Ресторан"]
        r -->|"1 : N"| p["Фото"]
        r ---|"N : M"| c["Кухня"]
    end
    subgraph menu["menu_db"]
        mc["Категория"] -->|"1 : N"| mi["Блюдо"]
    end
    subgraph booking["reservation_db"]
        t["Стол"] -->|"1 : N"| b["Бронь"]
    end
    r -. "UUID ресторана" .-> mc
    r -. "UUID ресторана" .-> t
```

## Пересчёт рейтинга

После создания или изменения отзыва `review-service` считает среднюю оценку и число отзывов. Он публикует событие `review.rating.recalculated` в обменник `restaurant.events`. Сообщение попадает в очередь `catalog.restaurant-rating`. Каталог читает его и записывает агрегаты в карточку ресторана.

```mermaid
flowchart LR
    rev["Review"] -->|"review.rating.recalculated"| mq["RabbitMQ"]
    mq -->|"catalog.restaurant-rating"| cat["Catalog"]
```

| Поле сообщения | Назначение |
| --- | --- |
| `eventId`, `occurredAt`, `source` | Идентификатор, время и источник события |
| `restaurantId` | Какой ресторан обновлять |
| `avgRating`, `reviewsCount` | Средняя оценка и количество отзывов |

Проверка доставки в [сценарии Postman](postman.md) читает `data.avgRating` и `data.reviewsCount` из каталога. Вложенная сводка `data.reviewsSummary` читается непосредственно из Review и может появиться раньше обновления каталога.
