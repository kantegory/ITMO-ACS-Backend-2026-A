# Микросервисная архитектура CarpetShop

Монолит (`src/`) разделён на 5 микросервисов с отдельными БД (database-per-service) и API Gateway.

## Сервисы

| Сервис | Порт | БД | Ответственность |
|--------|------|-----|-----------------|
| identity-service | 3001 | identity_db | Auth, users, admin/users |
| catalog-service | 3002 | catalog_db | Categories, carpets, images, inventory |
| cart-service | 3003 | cart_db | Shopping cart |
| order-service | 3004 | order_db | Orders, checkout saga, admin/orders |
| review-service | 3005 | review_db | Reviews & ratings |
| api-gateway | 8000 | — | Единая точка входа `/api/v1` |

## Запуск (локально)

1. Поднять PostgreSQL:
   ```bash
   docker compose up db -d
   ```

2. Создать БД (при первом запуске):
   ```bash
   npm run db:init
   ```

3. Запустить все сервисы:
   ```bash
   cp .env.microservices.example .env
   npm run dev:microservices
   ```

4. API: `http://localhost:8000/api/v1`

## Запуск (Docker Compose)

```bash
docker compose up --build
```

## Межсервисное взаимодействие

- **Sync REST** + заголовок `X-Service-Key` на `/internal/v1/*`
- **Checkout Saga**: order → cart → catalog (reserve) → order → clear cart
- **Cancel**: order → catalog (release stock)

Спецификация internal API: `docs/openapi-internal.yaml`

## Монолит

Прежний монолит сохранён в `src/` для справки. Запуск: `npm run dev:monolith`.
