# Микросервисная архитектура CarpetShop

Монолит разделён на 5 микросервисов с отдельными БД (database-per-service).
Точка входа — **nginx** API Gateway. Асинхронные события идут через **RabbitMQ**.

## Сервисы

| Сервис | Порт | БД | Ответственность |
|--------|------|-----|-----------------|
| identity-service | 3001 | identity_db | Auth, users, admin/users |
| catalog-service | 3002 | catalog_db | Categories, carpets, images, inventory |
| cart-service | 3003 | cart_db | Shopping cart |
| order-service | 3004 | order_db | Orders, checkout saga, admin/orders |
| review-service | 3005 | review_db | Reviews & ratings |
| **api-gateway (nginx)** | 8000 | — | Единая точка входа `/api/v1` |
| **rabbitmq** | 5672 / 15672 | — | Брокер сообщений (Management UI на :15672, guest/guest) |

## API Gateway (nginx)

Прежний Express-gateway заменён на **nginx** (`docker/nginx/default.conf`).
nginx проксирует `/api/v1/*` на доменные сервисы по префиксам пути; внутренние
эндпоинты `/internal/v1/*` наружу не выставляются. Особый случай —
`/api/v1/carpets/{id}/reviews` уходит в review-service, остальные `/carpets` —
в catalog-service.

## Запуск (Docker Compose — рекомендуется)

```bash
docker compose up --build
```

Поднимаются: PostgreSQL, RabbitMQ, 5 сервисов и nginx-gateway.
API: `http://localhost:8000/api/v1`. Админ: `admin@carpetshop.local` / `Admin12345!`.
RabbitMQ UI: `http://localhost:15672` (guest/guest).

## Запуск (локальная разработка)

> Инфраструктура (БД, RabbitMQ, nginx-gateway) — из Docker; сами сервисы — через node.
> Сервисы доступны напрямую на портах 3001–3005, а единый вход `:8000` даёт
> nginx-gateway из Docker.

```bash
docker compose up db rabbitmq api-gateway -d   # инфраструктура + шлюз
npm run db:init                                # создать 5 БД (при первом запуске)
cp .env.microservices.example .env
npm run dev:microservices                      # сервисы 3001-3005
```

## Межсервисное взаимодействие

### Синхронно (REST + `X-Service-Key` на `/internal/v1/*`)
Критичный путь, где нужен немедленный ответ:
- **Checkout Saga**: order → cart (получить корзину) → catalog (reserve остатков)
  → order (создать заказ). Компенсация при сбое — catalog (release остатков).
- **Cancel**: order → catalog (release остатков).
- Чтение: order/review → catalog (`getCarpetsBatch`), review → order (`has-purchase`).

### Асинхронно (RabbitMQ, topic-exchange `carpetshop.events`)
Некритичные побочные эффекты, допускающие отложенную согласованность:
- order-service публикует **`order.created`** и **`order.cancelled`**.
- cart-service подписан на **`order.created`** (очередь `cart.order-events`) и
  **асинхронно очищает корзину** пользователя. Раньше это был синхронный вызов
  `DELETE /internal/v1/carts/by-user/{id}` — теперь он остаётся только как
  ручной internal-эндпоинт, а штатный путь после оформления — событие.

Спецификация internal API: `docs/openapi-internal.yaml`.

## Что критично, а что нет

| Операция | Механизм | Почему |
|----------|----------|--------|
| Резерв остатков | синхронно (REST) | заказ нельзя создать без подтверждённого резерва |
| Создание заказа | синхронно (БД) | нужен немедленный ответ клиенту |
| Очистка корзины | асинхронно (RabbitMQ) | некритично; если задержится — заказ не пострадает |

## Монолит

Прежний монолит вынесен в отдельный проект `../express-typeorm-boilerplate`.
