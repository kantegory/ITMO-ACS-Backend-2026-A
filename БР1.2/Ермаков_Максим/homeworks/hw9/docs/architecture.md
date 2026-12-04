# Архитектура

Клиент отправляет HTTPS-запросы через Traefik на API Gateway. Gateway перенаправляет запросы в нужный сервис. При чтении карточки ресторана он собирает ответ из каталога, меню, сервиса бронирования и сервиса отзывов.

```mermaid
flowchart TB
    client["Swagger UI · Postman · клиент"] -->|"HTTPS"| ingress["Traefik"]
    ingress --> gw["API Gateway"]
    gw --> auth["Identity"]
    gw --> cat["Catalog"]
    gw --> menu["Menu"]
    gw --> res["Reservation"]
    gw --> rev["Review"]
    auth --> db[("PostgreSQL · пять баз")]
    cat --> db
    menu --> db
    res --> db
    rev --> db
```

| Компонент | Порт внутри сети | Ответственность и внешние маршруты |
| --- | --- | --- |
| API Gateway | 8200 | `/health`, `/api/v1`, маршрутизация и составные ответы |
| identity-service | 8201 | `/auth/*`, `/users/me`. Регистрация, JWT и профиль |
| catalog-service | 8202 | `/restaurants`, `/reference/*` для каталога и административные маршруты адресов, ресторанов и фото |
| menu-service | 8203 | `/restaurants/{restaurantId}/menu` и административные маршруты категорий и блюд |
| reservation-service | 8204 | `/reservations/*`, `/restaurants/{restaurantId}/availability` и административные маршруты столов и статуса брони |
| review-service | 8205 | `/restaurants/{restaurantId}/reviews/*`. Отзывы и пересчёт рейтинга |

В таблице пути сервисов указаны относительно `/api/v1`. Справочники ролей и статусов брони отдаёт Gateway. Между сервисами используется HTTP. Например, Gateway проверяет JWT через внутренний метод Identity, а Reservation запрашивает сведения о пользователе и ресторане для карточки брони. Клиенты работают с [публичным контрактом Gateway](api.md). Обмен событиями через RabbitMQ показан на странице [«Данные и события»](data.md).
