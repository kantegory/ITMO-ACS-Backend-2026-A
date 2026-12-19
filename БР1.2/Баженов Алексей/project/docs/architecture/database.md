# Базы данных и StatefulSet

## Схема (ERD)

```mermaid
erDiagram
    USER {
        int id PK
        varchar fullName
        varchar email UK
        varchar password "bcrypt hash"
    }
    RESTAURANT {
        int id PK
        varchar name
        text description
        varchar address
        varchar city
        varchar district
        varchar cuisineType
        varchar priceCategory
        varchar phone
        varchar openingTime
        varchar closingTime
    }
    TABLE {
        int id PK
        int restaurantId FK
        varchar tableNumber
        int capacity
        varchar locationDescription
        varchar status
    }
    MENU_ITEM {
        int id PK
        int restaurantId FK
        varchar name
        text description
        decimal price
        varchar category
        boolean isAvailable
    }
    RESTAURANT_PHOTO {
        int id PK
        int restaurantId FK
        varchar photoUrl
        varchar caption
        timestamp uploadedAt
    }
    RESERVATION {
        int id PK
        int userId "логическая ссылка на auth_user_db"
        int tableId "логическая ссылка на restaurant_db"
        date reservationDate
        varchar startTime
        varchar endTime
        int guestsCount
        varchar status "confirmed | cancelled"
        timestamp createdAt
    }
    REVIEW {
        int id PK
        int userId
        int restaurantId
        int rating "1..5"
        text comment
        timestamp createdAt
    }

    RESTAURANT ||--o{ TABLE : "has"
    RESTAURANT ||--o{ MENU_ITEM : "has"
    RESTAURANT ||--o{ RESTAURANT_PHOTO : "has"
    TABLE ||--o{ RESERVATION : "booked in"
```

Связи между сервисами — **логические** (по `id`), без внешних ключей между БД:
`reservation-service` проверяет пользователя и стол через internal HTTP.

## PostgreSQL: StatefulSet + репликация

- 4 базы: `auth-db`, `restaurant-db`, `reservation-db`, `review-db` в `restaurant-data`.
- Каждая — StatefulSet с `replicas: 2`: `-0` — primary (чтение/запись), `-1` — standby
  (`pg_basebackup -R`, `hot_standby`, read-only).
- Свой PVC на под: `data-<db>-0`, `data-<db>-1` (`local-path`, 1Gi).
- Потоковая репликация: `pg_stat_replication.state = streaming`, `sync_state = async`.
- Приложения подключаются к `<db>-primary` (селектор по `statefulset.kubernetes.io/pod-name: <db>-0`),
  read-only трафик — через `<db>-ro`.
- Шаблон: `project/k8s/overlays/prod/replication/statefulset.yaml`,
  рендер: `project/scripts/render-db-topology.sh <db>`.
- Инициализация primary: `initdb` от пользователя `postgres` через `su-exec`,
  `pg_hba.conf`: `host all all 0.0.0.0/0 md5` + `host replication all 0.0.0.0/0 md5`,
  пароль роли — `ALTER USER … WITH PASSWORD` из `POSTGRES_PASSWORD`.
- Failover автоматический не настроен: при падении primary standby повышается вручную.

Подробнее: [project/k8s/STATEFULSET.md](https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project/blob/main/project/k8s/STATEFULSET.md).
