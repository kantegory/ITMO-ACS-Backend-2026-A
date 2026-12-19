# Архитектура: обзор и диаграмма

Проект — набор из 4 микросервисов за API Gateway.

```mermaid
flowchart TB
    subgraph client[Клиент]
        U[Браузер / Postman / curl]
    end

    subgraph cluster[Kubernetes: k3d restaurant-booking]
        subgraph ns_app["namespace: restaurant"]
            GW[Service/Deployment gateway :8000<br/>JWT + прокси]
            A[auth-user-service :8001]
            R[restaurant-service :8002]
            Q[reservation-service :8003]
            V[review-service :8004]
        end
        subgraph ns_data["namespace: restaurant-data"]
            ADB[(auth-db-0 primary<br/>auth-db-1 standby)]
            RDB[(restaurant-db-0/1)]
            QDB[(reservation-db-0/1)]
            VDB[(review-db-0/1)]
            MQ[(RabbitMQ<br/>exchange restaurant.events)]
        end
    end

    U -->|nginx :82 → :8000| GW
    GW --> A
    GW --> R
    GW --> Q
    GW --> V

    A --> ADB
    R --> RDB
    Q --> QDB
    V --> VDB

    Q -. "GET /internal/v1/users/:id/exists" .-> A
    Q -. "GET /internal/v1/tables/:id/validate" .-> R
    V -. "POST /internal/v1/restaurants/:id/update-rating" .-> R

    Q -->|publish reservation.created/cancelled| MQ
    V -->|publish review.created| MQ
    MQ -->|subscribe| R
```

## Принципы

- **Database per service** — у каждого сервиса своя PostgreSQL.
- **API Gateway** — единственная точка входа, проверяет JWT (кроме `/api/auth/*`,
  публичных GET и `/docs`), проксирует запросы.
- **Sync-взаимодействие** — HTTP (axios) для внутренних проверок (`/internal/v1/...`),
  защищено заголовком `X-Internal-Token`.
- **Async-взаимодействие** — RabbitMQ, exchange `restaurant.events` типа `fanout`.

## Namespace в Kubernetes

| Namespace | Что там |
|---|---|
| `restaurant` | gateway + 4 сервиса (Deployment, Service, HPA) |
| `restaurant-data` | 4× PostgreSQL StatefulSet (по 2 реплики) + RabbitMQ + backup CronJob |
| `monitoring` | Prometheus, Grafana, Loki, Promtail, node-exporter, blackbox-exporter |

## Маршруты gateway (`project/gateway/config.json`)

```json
{
  "routes": {
    "/api/auth": "http://auth-user-service:8001",
    "/api/users": "http://auth-user-service:8001",
    "/api/restaurants": "http://restaurant-service:8002",
    "/api/reservations": "http://reservation-service:8003",
    "/api/reviews": "http://review-service:8004"
  }
}
```

Gateway пробрасывает полный путь (`/api/...`) в сервис; для `/docs` префикс
срезается (Swagger UI живёт в корне каждого сервиса по `/docs`).
