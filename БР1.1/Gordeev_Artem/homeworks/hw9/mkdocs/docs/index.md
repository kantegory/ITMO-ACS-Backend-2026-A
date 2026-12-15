# UnhappyJob — Платформа поиска работы и найма

**UnhappyJob** — микросервисное бэкенд-приложение на Go, реализующее платформу для соискателей и работодателей: регистрацию и JWT-аутентификацию, ведение профилей и компаний, управление резюме, публикацию и поиск вакансий, а также обработку откликов с асинхронными уведомлениями через Apache Kafka.

!!! info "Окружения"
    - **Продакшен (k3s HomeLab):** `https://unhappyjob.gortem.ru`
    - **Локальный запуск (Docker Compose):** `http://localhost:8080`
    - **Интерактивный Swagger UI на шлюзе:** `/api-docs`

## Технологический стек

| Компонент | Технология / Версия | Назначение |
| :--- | :--- | :--- |
| Язык и HTTP-фреймворк | Go 1.26, Gin (`gin-gonic/gin`) | Реализация микросервисов и API Gateway |
| ORM и драйвер БД | GORM (`gorm.io/gorm`), `pgx/v5` | Миграции (`AutoMigrate`) и работа с PostgreSQL |
| Аутентификация | JWT HS256 (`golang-jwt/jwt/v5`), `bcrypt` | Выпуск и валидация Bearer-токенов (TTL 24 ч) |
| Базы данных и пулинг | PostgreSQL 15 + PgBouncer 1.26 | Изолированные БД по паттерну Database-per-Service |
| Брокер сообщений | Apache Kafka 4.4.0 (`segmentio/kafka-go`) | Асинхронная доставка доменных событий |
| Оркестрация и GitOps | Kubernetes (k3s), Helm (`app-template`), ArgoCD | Развёртывание и синхронизация манифестов |
| CI/CD и реестр | GitHub Actions, GHCR (`ghcr.io/jubastik/acs-*`) | Сборка образов, `go vet`, обновление тегов в GitOps |
| Наблюдаемость | Grafana 13, Prometheus 3, Loki 3, Alloy, Alertmanager | Метрики, healthcheck-пробы, логи и алерты в Telegram |

## Состав сервисов

1. **api-gateway** (`:8080`) — единая точка входа, проверка JWT, проксирование `/v1/*` и инъекция заголовков `X-User-ID`, `X-User-Role`.
2. **auth-service** (`:8081`) — регистрация, вход, смена пароля, выдача JWT, публикация `UserRegistered` в Kafka.
3. **profile-service** (`:8082`) — профили соискателей (`job_seeker`), работодателей (`employer`) и компаний.
4. **resume-service** (`:8083`) — резюме соискателей с навыками, образованием и опытом работы.
5. **job-service** (`:8084`) — справочник отраслей, вакансии, поиск с фильтрацией и отклики кандидатов.
6. **notification-service** (`:8085`) — потребитель топиков Kafka (`user-events`, `job-events`) и HTTP-проба `/health`.

## Быстрые ссылки

- [Архитектура системы](architecture.md) — схема взаимодействия микросервисов, API Gateway и внутренних вызовов.
- [Базы данных](databases.md) — схемы таблиц `auth_db`, `profile_db`, `resume_db`, `job_db` и конфигурация PgBouncer.
- [События Kafka](events.md) — топики, форматы JSON-сообщений и обработка в `notification-service`.
- [Развёртывание и мониторинг](deployment.md) — локальный запуск в Docker Compose, k3s + ArgoCD и стек наблюдаемости.
- [Документация API и Postman](api.md) — встроенный Swagger UI (`openapi.yaml`) и инструкции по Postman-коллекции.
