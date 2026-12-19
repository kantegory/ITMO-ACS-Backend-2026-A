# Restaurant Booking

Микросервисное приложение бронирования столов в ресторанах. Проект по курсу
**ITMO ACS Backend 2026**.

- Репозиторий: [Nillkiga/ITMO-ACS-Backend-2026-project](https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project)
- Стенд: `http://82.179.250.71:82` (nginX → gateway), k3d-кластер `restaurant-booking`
- Postman-коллекция: [docs/postman/collection.json](./postman/collection.json)

## Состав

| Компонент | Порт | Назначение | БД |
|---|---|---|---|
| `gateway` | 8000 | Единая точка входа, JWT, проксирование, `/health` | — |
| `auth-user-service` | 8001 | Регистрация, вход, профиль, JWT | `auth_user_db` |
| `restaurant-service` | 8002 | Рестораны, столы, меню, фото | `restaurant_db` |
| `reservation-service` | 8003 | Бронирования | `reservation_db` |
| `review-service` | 8004 | Отзывы и рейтинги | `review_db` |
| RabbitMQ | 5672 / 15672 | События `restaurant.events` (fanout) | — |

Стек: Node.js + TypeScript, Express, `routing-controllers`, TypeORM, PostgreSQL 16,
RabbitMQ 3, Docker Compose, Kubernetes (k3d), Prometheus/Grafana/Loki, GitHub Actions.

## Разделы документации

- **Архитектура**: [обзор и диаграмма](./architecture/overview.md), [БД и StatefulSet](./architecture/database.md),
  [RabbitMQ и события](./architecture/messaging.md)
- **API**: [обзор и Postman](./api/overview.md), встроенный Swagger UI по сервисам,
  [коллекция Postman](./postman/README.md)
- **Руководства**: [локальный запуск](./guides/local-setup.md),
  [деплой в Kubernetes и CI/CD](./guides/deployment.md), [мониторинг](./guides/monitoring.md)

```mermaid
flowchart LR
    Client -->|HTTP :82| Gateway[gateway :8000]
    Gateway -->|/api/auth, /api/users| Auth[auth-user-service :8001]
    Gateway -->|/api/restaurants| Rest[restaurant-service :8002]
    Gateway -->|/api/reservations| Resv[reservation-service :8003]
    Gateway -->|/api/reviews| Rev[review-service :8004]
    Auth --> AuthDB[(auth_user_db)]
    Rest --> RestDB[(restaurant_db)]
    Resv --> ResvDB[(reservation_db)]
    Rev --> RevDB[(review_db)]
    Resv -.->|internal HTTP| Auth
    Resv -.->|internal HTTP| Rest
    Rev -.->|internal HTTP| Rest
    Resv -->|publish| MQ[(RabbitMQ)]
    Rev -->|publish| MQ
    Rest -->|subscribe| MQ
```

## Быстрый старт

```bash
cd project
cp .env.example .env        # заполнить переменные
docker compose up -d
curl http://localhost:8010/health
```

Подробнее — [Локальный запуск](./guides/local-setup.md).
