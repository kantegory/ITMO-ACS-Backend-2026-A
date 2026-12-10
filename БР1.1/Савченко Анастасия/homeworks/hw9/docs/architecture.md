# Архитектура

Клиент знает один адрес, адрес шлюза. Дальше шлюз смотрит на префикс пути и решает, кому отдать запрос.

```mermaid
flowchart TB
    client([Клиент / Postman / Swagger UI])
    subgraph edge [Вход]
        nginx[nginx или ingress-nginx]
        gw[api-gateway :3000]
    end
    subgraph services [Сервисы]
        auth[auth-service :8001]
        rest[restaurant-service :8002]
        book[booking-service :8003]
    end
    subgraph data [PostgreSQL]
        adb[(auth_db)]
        rdb[(restaurant_db)]
        bdb[(booking_db)]
    end
    client --> nginx --> gw
    gw -- "/auth, /users" --> auth
    gw -- "/restaurants, /cuisines, /dishes, /photos" --> rest
    gw -- "/reservations, /reviews, /restaurants/:id/reviews" --> book
    book -. "internal: есть ли ресторан и столик" .-> rest
    auth --> adb
    rest --> rdb
    book --> bdb
```

## Маршруты шлюза

| Префикс | Куда |
|---|---|
| `/api/v1/auth/*`, `/api/v1/users/*` | auth-service |
| `/api/v1/cuisines`, `/api/v1/dishes/*`, `/api/v1/photos/*` | restaurant-service |
| `/api/v1/restaurants/*` | restaurant-service, кроме путей с `/reviews` |
| `/api/v1/restaurants/:id/reviews` | booking-service |
| `/api/v1/reservations/*`, `/api/v1/reviews/*` | booking-service |
| `/api-docs` | Swagger UI самого шлюза |

!!! bug "Нашлось, пока писала документацию"
    Маршрута `/api/v1/reviews/*` в шлюзе не было. Создать отзыв получалось, а вот изменить
    или удалить его снаружи было нельзя: шлюз отвечал HTML-страницей `Cannot PATCH`.
    Всплыло на Postman-примерах, маршрут добавлен. Вот ради таких находок документацию
    и стоит сверять с живым кодом, а не со старой схемой.

## Почему именно так

**База на сервис.** У каждого сервиса своя БД, и никто не лезет в чужие таблицы. Booking-service не может сделать `JOIN` с ресторанами, и это неудобно. Зато restaurant-service можно переписать хоть целиком, бронирование об этом не узнает.

**Синхронные внутренние вызовы.** Очередей в проекте нет. Когда booking-service создаёт бронь, он по HTTP спрашивает restaurant-service, существует ли столик. Просто и наглядно, но если restaurant-service лежит, бронь не создать. Подробнее в [Взаимодействие сервисов](interactions.md).

**Шлюз без логики.** Он ничего не проверяет и токены не разбирает, просто проксирует. Проверка JWT живёт в auth и booking. Дублирование есть, но каждый сервис можно запустить и проверить отдельно.

## Авторизация

```mermaid
sequenceDiagram
    participant C as Клиент
    participant G as api-gateway
    participant A as auth-service
    participant B as booking-service
    C->>G: POST /api/v1/auth/login
    G->>A: проксирует
    A-->>C: access_token (1 ч), refresh_token (7 дн)
    C->>G: GET /api/v1/reservations<br/>Authorization: Bearer ...
    G->>B: проксирует вместе с заголовком
    B->>B: jwt.verify общим JWT_SECRET
    B-->>C: брони пользователя
```

Секрет `JWT_SECRET` общий у auth и booking. Локально он приходит из `.env`, в Kubernetes из Secret.
