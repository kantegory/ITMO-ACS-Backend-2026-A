# CarpetShop — микросервисная архитектура

Интернет-магазин ковров (CarpetShop), разделённый на микросервисы по принципу
**database-per-service**.

Подробный дизайн: [docs/MICROSERVICES.md](docs/MICROSERVICES.md),
internal-контракты: [docs/openapi-internal.yaml](docs/openapi-internal.yaml).

## Сервисы

| Сервис           | Порт | БД          | Ответственность                        |
| ---------------- | ---- | ----------- | -------------------------------------- |
| api-gateway (nginx) | 8000 | —        | Единая точка входа `/api/v1`           |
| identity-service | 3001 | identity_db | Auth, users, admin/users               |
| catalog-service  | 3002 | catalog_db  | Categories, carpets, images, inventory |
| cart-service     | 3003 | cart_db     | Корзина                                |
| order-service    | 3004 | order_db    | Заказы, checkout saga, admin/orders    |
| review-service   | 3005 | review_db   | Отзывы и рейтинги                      |
| rabbitmq         | 5672/15672 | —    | Брокер сообщений (UI :15672, guest/guest) |

Шлюз — **nginx** (`docker/nginx/default.conf`). Асинхронные события (`order.created` →
очистка корзины) идут через **RabbitMQ**. Подробнее: [docs/MICROSERVICES.md](docs/MICROSERVICES.md).

## Запуск через Docker Compose (рекомендуется)

```bash
docker compose up --build
```

API: `http://localhost:8000/api/v1`. Админ: `admin@carpetshop.local` / `Admin12345!`.

## Локальная разработка

```bash
docker compose up db -d            # только PostgreSQL (порт 15432)
npm install
npm run db:init                    # создать 5 БД
cp .env.microservices.example .env
npm run dev:microservices          # все сервисы + gateway
```

Отдельные сервисы: `npm run dev:gateway`, `npm run dev:identity`,
`npm run dev:catalog`, `npm run dev:cart`, `npm run dev:order`, `npm run dev:review`.

## Межсервисное взаимодействие

- **Sync REST** + заголовок `X-Service-Key` на `/internal/v1/*`
- **Checkout Saga**: order → cart → catalog (reserve) → order → clear cart
- **Cancel**: order → catalog (release stock)
