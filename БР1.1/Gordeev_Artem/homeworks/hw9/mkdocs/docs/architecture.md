# Архитектура системы

Платформа **UnhappyJob** построена по микросервисной архитектуре с единым шлюзом **API Gateway**, изолированными базами данных (**Database-per-Service**) и асинхронной шиной событий на базе **Apache Kafka**.

## Компоненты и границы ответственности

| Сервис | Порт | Внешние маршруты (`/v1/...`) | Внутренние маршруты (`/internal/...`) | Зависимости |
| :--- | :--- | :--- | :--- | :--- |
| **api-gateway** | `8080` | Проксирование всех `/v1/*`, `/health`, `/api-docs` | — | Все HTTP-сервисы |
| **auth-service** | `8081` | `/v1/auth/*` | `/internal/users/:id`, `/internal/users/batch` | `auth_db`, Kafka |
| **profile-service** | `8082` | `/v1/profile/*`, `/v1/companies*` | `/internal/companies/:company_id`, `/internal/employers/:user_id`, `/internal/job-seekers/:user_id` | `profile_db`, `auth-service` |
| **resume-service** | `8083` | `/v1/resumes*` | `/internal/resumes/:resume_id`, `/internal/resumes/by-owner/:user_id` | `resume_db` |
| **job-service** | `8084` | `/v1/jobs*`, `/v1/applications*`, `/v1/industries` | — | `job_db`, `profile-service`, `resume-service`, Kafka |
| **notification-service** | `8085` | `/health` | — | Kafka (`user-events`, `job-events`) |

## Общая схема взаимодействия

```mermaid
flowchart LR
    Client["Клиент / Postman / Swagger UI"] --> Ingress["Traefik Ingress / Zoraxy"]
    Ingress --> GW["api-gateway :8080<br/>(JWT Middleware)"]

    GW -->|"/v1/auth/*"| Auth["auth-service :8081"]
    GW -->|"/v1/profile/*<br/>/v1/companies*"| Profile["profile-service :8082"]
    GW -->|"/v1/resumes*"| Resume["resume-service :8083"]
    GW -->|"/v1/jobs*, /v1/applications*<br/>/v1/industries"| Job["job-service :8084"]

    Profile -.->|"GET /internal/users/:id"| Auth
    Job -.->|"GET /internal/employers/:user_id"| Profile
    Job -.->|"GET /internal/resumes/by-owner/:user_id"| Resume

    Auth --> PgBouncer["PgBouncer :6432<br/>(HomeLab) / PostgreSQL 15"]
    Profile --> PgBouncer
    Resume --> PgBouncer
    Job --> PgBouncer

    PgBouncer --> AuthDB[("auth_db")]
    PgBouncer --> ProfileDB[("profile_db")]
    PgBouncer --> ResumeDB[("resume_db")]
    PgBouncer --> JobDB[("job_db")]

    Auth -->|"user-events"| Kafka[("Apache Kafka :9092")]
    Job -->|"job-events"| Kafka
    Kafka -->|"Consumer Group:<br/>notification-service-group"| Notify["notification-service :8085"]
```

## Механизм аутентификации и авторизации

1. Пользователь регистрируется (`POST /v1/auth/register`) или входит (`POST /v1/auth/login`) с ролью `job_seeker` или `employer`.
2. `auth-service` возвращает JWT (алгоритм `HS256`, срок жизни **24 часа**), содержащий поля `user_id`, `email` и `role`.
3. На всех защищённых запросах `api-gateway` проверяет заголовок `Authorization: Bearer <token>`, декодирует claims и передаёт доверенные заголовки `X-User-ID` и `X-User-Role` в целевой микросервис.
4. Микросервисы проверяют права через `RoleMiddleware` и используют `X-User-ID` для проверки владения ресурсом.

!!! warning "Внутренние маршруты"
    Эндпоинты `/internal/*` не проксируются через `api-gateway` и доступны только внутри сети Docker Compose или кластера Kubernetes.

## Сценарий отклика на вакансию (Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    actor Seeker as Соискатель
    participant GW as api-gateway
    participant Job as job-service
    participant Resume as resume-service
    participant DB as job_db (PostgreSQL)
    participant Kafka as Kafka (job-events)
    participant Notify as notification-service

    Seeker->>GW: POST /v1/jobs/{id}/apply (Bearer JWT, resume_id)
    GW->>GW: Валидация JWT -> X-User-ID, X-User-Role=job_seeker
    GW->>Job: Проксирование запроса с X-User-*
    Job->>DB: Проверка существования вакансии
    Job->>Resume: GET /internal/resumes/by-owner/{user_id}?resume_id=...
    Resume-->>Job: 200 OK {"valid": true}
    Job->>DB: INSERT INTO job_applications (status='sent')
    Job-->>Kafka: Публикация ApplicationSubmitted (асинхронно)
    Job-->>GW: 201 Created {"id": "..."}
    GW-->>Seeker: 201 Created
    Kafka-->>Notify: Чтение события из топика job-events
    Notify->>Notify: Логирование уведомления для employer_id
```
