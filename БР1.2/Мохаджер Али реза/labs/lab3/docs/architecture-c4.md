# Архитектура CarpetShop — C4 (Container diagram)

Нотация **C4, уровень 2 (Containers)**. Диаграмма — как код (Mermaid),
рендерится на GitHub и в большинстве IDE. Источник правды по составу
сервисов — [`MICROSERVICES.md`](./MICROSERVICES.md).

## C4 Level 2 — Containers

```mermaid
C4Container
    title CarpetShop — Container diagram (C4 L2)

    Person(customer, "Покупатель", "Просматривает каталог, оформляет заказы, пишет отзывы")
    Person(admin, "Администратор", "Управляет каталогом, заказами и пользователями")

    System_Boundary(shop, "CarpetShop") {
        Container(gateway, "API Gateway", "nginx", "Единая точка входа :8000, маршрутизация /api/v1/* по префиксам пути")

        Container(identity, "identity-service", "Node.js / Express :3001", "Auth, users, admin/users")
        Container(catalog, "catalog-service", "Node.js / Express :3002", "Categories, carpets, images, inventory")
        Container(cart, "cart-service", "Node.js / Express :3003", "Корзина покупок")
        Container(order, "order-service", "Node.js / Express :3004", "Заказы, checkout-saga, admin/orders")
        Container(review, "review-service", "Node.js / Express :3005", "Отзывы и рейтинги")

        ContainerDb(identityDb, "identity_db", "PostgreSQL", "Пользователи, роли")
        ContainerDb(catalogDb, "catalog_db", "PostgreSQL", "Каталог, остатки")
        ContainerDb(cartDb, "cart_db", "PostgreSQL", "Корзины")
        ContainerDb(orderDb, "order_db", "PostgreSQL", "Заказы")
        ContainerDb(reviewDb, "review_db", "PostgreSQL", "Отзывы")

        ContainerQueue(rabbit, "RabbitMQ", "topic exchange carpetshop.events", "Асинхронные доменные события")
    }

    Rel(customer, gateway, "HTTPS /api/v1", "REST/JSON")
    Rel(admin, gateway, "HTTPS /api/v1", "REST/JSON")

    Rel(gateway, identity, "/api/v1/auth, /users", "REST")
    Rel(gateway, catalog, "/api/v1/categories, /carpets", "REST")
    Rel(gateway, cart, "/api/v1/cart", "REST")
    Rel(gateway, order, "/api/v1/orders", "REST")
    Rel(gateway, review, "/api/v1/carpets/{id}/reviews", "REST")

    Rel(identity, identityDb, "читает/пишет", "TypeORM")
    Rel(catalog, catalogDb, "читает/пишет", "TypeORM")
    Rel(cart, cartDb, "читает/пишет", "TypeORM")
    Rel(order, orderDb, "читает/пишет", "TypeORM")
    Rel(review, reviewDb, "читает/пишет", "TypeORM")

    Rel(order, cart, "получить корзину", "REST /internal/v1 + X-Service-Key")
    Rel(order, catalog, "reserve / release остатков", "REST /internal/v1 + X-Service-Key")
    Rel(review, catalog, "getCarpetsBatch", "REST /internal/v1 + X-Service-Key")
    Rel(review, order, "has-purchase", "REST /internal/v1 + X-Service-Key")

    Rel(order, rabbit, "публикует order.created / order.cancelled", "AMQP")
    Rel(rabbit, cart, "доставляет order.created (cart.order-events)", "AMQP")

    UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="2")
```

## Как читать

- **Сплошные стрелки от gateway** — синхронный REST наружу (`/api/v1`).
- **Стрелки между сервисами** — синхронный internal-REST (`/internal/v1`,
  защищён заголовком `X-Service-Key`); это критичный путь checkout-saga.
- **Стрелки через RabbitMQ** — асинхронные события (некритичные побочные
  эффекты, eventual consistency). См. раздел «Межсервисное взаимодействие»
  в [`MICROSERVICES.md`](./MICROSERVICES.md).
- Каждый сервис владеет своей БД (**database-per-service**) — прямого доступа
  к чужой БД нет, только через API/события.

## Рендеринг в PNG/SVG (опционально)

```bash
# через mermaid-cli (если нужен статичный экспорт)
npx -y @mermaid-js/mermaid-cli -i docs/architecture-c4.md -o docs/architecture-c4.svg
```
