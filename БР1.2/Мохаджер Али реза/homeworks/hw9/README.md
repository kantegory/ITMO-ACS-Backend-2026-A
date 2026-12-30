# ДЗ9. Карта HTTP API CarpetShop

Источник — [код ДЗ8](../hw8/app/) на момент создания ветки hw9 (34c549c). Статический анализ зарегистрированных контроллеров и middleware. Единица учёта — метод и путь в конкретном компоненте. Автоматические HEAD и OPTIONS не включены. Явный HEAD учтён.

## Состав API

| Компонент | Порт | Через шлюз | Внутренние | Health |
|---|---:|---:|---:|---:|
| identity-service | 3001 | 9 | 2 | 1 |
| catalog-service | 3002 | 13 | 4 | 1 |
| cart-service | 3003 | 5 | 2 | 1 |
| order-service | 3004 | 6 | 2 | 1 |
| review-service | 3005 | 5 | 3 | 1 |
| api-gateway | 80 | 0 | 0 | 1 |

Всего 57 операций. Шлюз проксирует 38 из них без изменения пути. Локальный GET /health шлюза возвращает собственный ответ NGINX. [Ingress](../hw8/k8s/manifests/04-ingress.yaml) публикует только /api/v1. Внутренние запросы идут напрямую к сервису с X-Service-Key.

JWT передаётся в Authorization в формате Bearer. Доступ через шлюз не означает анонимный доступ. Контроль прав показан по middleware и явным проверкам владельца в контроллерах.

## Правила [NGINX](../hw8/app/docker/nginx/default.conf)

Сначала выбирается самый длинный префикс, затем проверяется регулярное выражение для отзывов. Правила проксирования не добавляют новых операций.

| Тип | Путь | Upstream |
|---|---|---|
| prefix | `/api/v1/auth` | `identity_up` |
| prefix | `/api/v1/admin/users` | `identity_up` |
| prefix | `/api/v1/users` | `identity_up` |
| prefix | `/api/v1/users/me/orders` | `order_up` |
| prefix | `/api/v1/users/me/reviews` | `review_up` |
| prefix | `/api/v1/orders` | `order_up` |
| prefix | `/api/v1/admin/orders` | `order_up` |
| prefix | `/api/v1/cart` | `cart_up` |
| prefix | `/api/v1/categories` | `catalog_up` |
| regex | `^/api/v1/carpets/[^/]+/reviews` | `review_up` |
| prefix | `/api/v1/carpets` | `catalog_up` |

## API через шлюз

| Сервис | Метод | Путь | Доступ | Код |
|---|---|---|---|---|
| identity-service | POST | `/api/v1/auth/register` | Без токена | [L26](../hw8/app/services/identity-service/src/controllers/auth.controller.ts#L26) |
| identity-service | POST | `/api/v1/auth/login` | Без токена | [L62](../hw8/app/services/identity-service/src/controllers/auth.controller.ts#L62) |
| identity-service | GET | `/api/v1/users/me` | JWT | [L25](../hw8/app/services/identity-service/src/controllers/user.controller.ts#L25) |
| identity-service | PATCH | `/api/v1/users/me` | JWT | [L31](../hw8/app/services/identity-service/src/controllers/user.controller.ts#L31) |
| identity-service | DELETE | `/api/v1/users/me` | JWT | [L51](../hw8/app/services/identity-service/src/controllers/user.controller.ts#L51) |
| identity-service | GET | `/api/v1/admin/users` | JWT ADMIN | [L34](../hw8/app/services/identity-service/src/controllers/admin.controller.ts#L34) |
| identity-service | GET | `/api/v1/admin/users/:id` | JWT ADMIN | [L44](../hw8/app/services/identity-service/src/controllers/admin.controller.ts#L44) |
| identity-service | DELETE | `/api/v1/admin/users/:id` | JWT ADMIN | [L54](../hw8/app/services/identity-service/src/controllers/admin.controller.ts#L54) |
| identity-service | PATCH | `/api/v1/admin/users/:id/role` | JWT ADMIN | [L62](../hw8/app/services/identity-service/src/controllers/admin.controller.ts#L62) |
| catalog-service | GET | `/api/v1/categories` | Без токена | [L30](../hw8/app/services/catalog-service/src/controllers/categories.controller.ts#L30) |
| catalog-service | POST | `/api/v1/categories` | JWT ADMIN | [L35](../hw8/app/services/catalog-service/src/controllers/categories.controller.ts#L35) |
| catalog-service | GET | `/api/v1/categories/:id` | Без токена | [L46](../hw8/app/services/catalog-service/src/controllers/categories.controller.ts#L46) |
| catalog-service | PATCH | `/api/v1/categories/:id` | JWT ADMIN | [L53](../hw8/app/services/catalog-service/src/controllers/categories.controller.ts#L53) |
| catalog-service | DELETE | `/api/v1/categories/:id` | JWT ADMIN | [L68](../hw8/app/services/catalog-service/src/controllers/categories.controller.ts#L68) |
| catalog-service | GET | `/api/v1/carpets` | Без токена | [L102](../hw8/app/services/catalog-service/src/controllers/carpets.controller.ts#L102) |
| catalog-service | POST | `/api/v1/carpets` | JWT ADMIN | [L151](../hw8/app/services/catalog-service/src/controllers/carpets.controller.ts#L151) |
| catalog-service | GET | `/api/v1/carpets/:id` | Без токена | [L177](../hw8/app/services/catalog-service/src/controllers/carpets.controller.ts#L177) |
| catalog-service | PATCH | `/api/v1/carpets/:id` | JWT ADMIN | [L189](../hw8/app/services/catalog-service/src/controllers/carpets.controller.ts#L189) |
| catalog-service | DELETE | `/api/v1/carpets/:id` | JWT ADMIN | [L225](../hw8/app/services/catalog-service/src/controllers/carpets.controller.ts#L225) |
| catalog-service | GET | `/api/v1/carpets/:id/images` | Без токена | [L34](../hw8/app/services/catalog-service/src/controllers/carpet-images.controller.ts#L34) |
| catalog-service | POST | `/api/v1/carpets/:id/images` | JWT ADMIN | [L45](../hw8/app/services/catalog-service/src/controllers/carpet-images.controller.ts#L45) |
| catalog-service | DELETE | `/api/v1/carpets/:carpet_id/images/:image_id` | JWT ADMIN | [L66](../hw8/app/services/catalog-service/src/controllers/carpet-images.controller.ts#L66) |
| cart-service | GET | `/api/v1/cart` | JWT | [L86](../hw8/app/services/cart-service/src/controllers/cart.controller.ts#L86) |
| cart-service | POST | `/api/v1/cart/items` | JWT | [L92](../hw8/app/services/cart-service/src/controllers/cart.controller.ts#L92) |
| cart-service | PATCH | `/api/v1/cart/items/:item_id` | JWT | [L127](../hw8/app/services/cart-service/src/controllers/cart.controller.ts#L127) |
| cart-service | DELETE | `/api/v1/cart/items/:item_id` | JWT | [L150](../hw8/app/services/cart-service/src/controllers/cart.controller.ts#L150) |
| cart-service | DELETE | `/api/v1/cart/clear` | JWT | [L164](../hw8/app/services/cart-service/src/controllers/cart.controller.ts#L164) |
| order-service | POST | `/api/v1/orders` | JWT | [L34](../hw8/app/services/order-service/src/controllers/orders.controller.ts#L34) |
| order-service | GET | `/api/v1/orders/:id` | JWT (владелец или ADMIN) | [L43](../hw8/app/services/order-service/src/controllers/orders.controller.ts#L43) |
| order-service | POST | `/api/v1/orders/:id/cancel` | JWT (владелец или ADMIN) | [L61](../hw8/app/services/order-service/src/controllers/orders.controller.ts#L61) |
| order-service | GET | `/api/v1/users/me/orders` | JWT | [L14](../hw8/app/services/order-service/src/controllers/user-orders.controller.ts#L14) |
| order-service | GET | `/api/v1/admin/orders` | JWT ADMIN | [L34](../hw8/app/services/order-service/src/controllers/admin.controller.ts#L34) |
| order-service | PATCH | `/api/v1/admin/orders/:id/status` | JWT ADMIN | [L51](../hw8/app/services/order-service/src/controllers/admin.controller.ts#L51) |
| review-service | GET | `/api/v1/carpets/:id/reviews` | Без токена | [L45](../hw8/app/services/review-service/src/controllers/reviews.controller.ts#L45) |
| review-service | POST | `/api/v1/carpets/:id/reviews` | JWT | [L69](../hw8/app/services/review-service/src/controllers/reviews.controller.ts#L69) |
| review-service | PATCH | `/api/v1/carpets/:carpet_id/reviews/:review_id` | JWT (владелец или ADMIN) | [L107](../hw8/app/services/review-service/src/controllers/reviews.controller.ts#L107) |
| review-service | DELETE | `/api/v1/carpets/:carpet_id/reviews/:review_id` | JWT (владелец или ADMIN) | [L138](../hw8/app/services/review-service/src/controllers/reviews.controller.ts#L138) |
| review-service | GET | `/api/v1/users/me/reviews` | JWT | [L14](../hw8/app/services/review-service/src/controllers/user-reviews.controller.ts#L14) |

## Межсервисные операции

| Сервис | Метод | Путь | Доступ | Код |
|---|---|---|---|---|
| identity-service | GET | `/internal/v1/users/:userId` | X-Service-Key | [L13](../hw8/app/services/identity-service/src/controllers/internal.controller.ts#L13) |
| identity-service | HEAD | `/internal/v1/users/:userId/exists` | X-Service-Key | [L22](../hw8/app/services/identity-service/src/controllers/internal.controller.ts#L22) |
| catalog-service | GET | `/internal/v1/carpets/:carpetId` | X-Service-Key | [L48](../hw8/app/services/catalog-service/src/controllers/internal.controller.ts#L48) |
| catalog-service | GET | `/internal/v1/carpets` | X-Service-Key | [L66](../hw8/app/services/catalog-service/src/controllers/internal.controller.ts#L66) |
| catalog-service | POST | `/internal/v1/inventory/reserve` | X-Service-Key | [L87](../hw8/app/services/catalog-service/src/controllers/internal.controller.ts#L87) |
| catalog-service | POST | `/internal/v1/inventory/release` | X-Service-Key | [L148](../hw8/app/services/catalog-service/src/controllers/internal.controller.ts#L148) |
| cart-service | GET | `/internal/v1/carts/by-user/:userId` | X-Service-Key | [L15](../hw8/app/services/cart-service/src/controllers/internal.controller.ts#L15) |
| cart-service | DELETE | `/internal/v1/carts/by-user/:userId` | X-Service-Key | [L34](../hw8/app/services/cart-service/src/controllers/internal.controller.ts#L34) |
| order-service | GET | `/internal/v1/orders/by-user/:userId` | X-Service-Key | [L15](../hw8/app/services/order-service/src/controllers/internal.controller.ts#L15) |
| order-service | GET | `/internal/v1/orders/has-purchase` | X-Service-Key | [L32](../hw8/app/services/order-service/src/controllers/internal.controller.ts#L32) |
| review-service | GET | `/internal/v1/reviews/by-user/:userId` | X-Service-Key | [L13](../hw8/app/services/review-service/src/controllers/internal.controller.ts#L13) |
| review-service | GET | `/internal/v1/reviews/aggregate` | X-Service-Key | [L22](../hw8/app/services/review-service/src/controllers/internal.controller.ts#L22) |
| review-service | GET | `/internal/v1/reviews/by-carpet/:carpetId/aggregate` | X-Service-Key | [L51](../hw8/app/services/review-service/src/controllers/internal.controller.ts#L51) |

## Проверки готовности HTTP-сервера

| Сервис | Метод | Путь | Доступ | Код |
|---|---|---|---|---|
| identity-service | GET | `/health` | Без токена | [L25](../hw8/app/services/shared/src/create-service-app.ts#L25) |
| catalog-service | GET | `/health` | Без токена | [L25](../hw8/app/services/shared/src/create-service-app.ts#L25) |
| cart-service | GET | `/health` | Без токена | [L25](../hw8/app/services/shared/src/create-service-app.ts#L25) |
| order-service | GET | `/health` | Без токена | [L25](../hw8/app/services/shared/src/create-service-app.ts#L25) |
| review-service | GET | `/health` | Без токена | [L25](../hw8/app/services/shared/src/create-service-app.ts#L25) |
| api-gateway | GET | `/health` | Без токена | [L35](../hw8/app/docker/nginx/default.conf#L35) |

## Воспроизведение

Из каталога hw9 выполните `python extract.py` (Python 3.10+). Скрипт обновляет этот файл и [JSON](endpoints.json) с путями Express и OpenAPI. Сетевые запросы не выполняются.

## Документация ДЗ9

[Postman](postman/README.md) · [OpenAPI](docs/api/public.yaml) · [Запуск Swagger UI и MkDocs](DOCUMENTATION.md)
