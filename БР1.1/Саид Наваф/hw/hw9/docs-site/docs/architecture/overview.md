# Архитектура

## Реализованная архитектура

Запрос из браузера попадает на Ingress (Traefik), затем в Service, который распределяет его между тремя подами приложения. Приложение работает с одной базой PostgreSQL.

```mermaid
flowchart LR
    client["Клиент"] --> ingress["Ingress Traefik<br/>jobsearch.localtest.me:8081"]
    ingress --> svc["Service job-search-api"]
    svc --> p1["Pod 1"]
    svc --> p2["Pod 2"]
    svc --> p3["Pod 3"]
    p1 --> db[("PostgreSQL<br/>StatefulSet postgres-0")]
    p2 --> db
    p3 --> db
```

Приложение запускается в трёх репликах на разных узлах кластера. Пароль базы данных и ключ JWT хранятся в Kubernetes Secrets, остальная настройка лежит в ConfigMap. К базе могут подключаться только поды приложения и blackbox-exporter, это задано сетевой политикой.

## Устройство кода

| Пакет | Назначение |
|---|---|
| `cmd/api` | точка входа, чтение конфигурации, запуск сервера |
| `internal/config` | переменные окружения: `DATABASE_URL`, `JWT_SECRET`, `PORT`, `ENVIRONMENT` |
| `internal/db` | подключение к PostgreSQL и миграции (`001_init.sql`, `002_seed.sql`), применяются при старте |
| `internal/handler` | HTTP-обработчики и маршрутизатор (`router.go`) |
| `internal/middleware` | проверка токена JWT |
| `internal/repository` | SQL-запросы |
| `internal/model` | структуры данных |
| `internal/docs` | спецификация OpenAPI и страница Swagger UI |

## Роли и доступ

Пользователь регистрируется с ролью `applicant` (соискатель) или `employer` (работодатель). После регистрации или входа выдаётся токен JWT (HS256, срок действия 24 часа), который передаётся в заголовке `Authorization: Bearer <token>`.

| Операция | Кто может |
|---|---|
| Категории, список и просмотр вакансий и резюме | любой, токен не нужен |
| Создание вакансии | `employer` |
| Создание резюме, отклик на вакансию | `applicant` |
| Профиль, списки откликов, смена статуса | любой авторизованный пользователь |

## Целевая архитектура (проект ДЗ4 и ДЗ7)

!!! note "Это дизайн, а не реализация"
    В репозитории нет кода четырёх сервисов. Схема показывает архитектуру, спроектированную в ДЗ4 и перенесённую в облако в дизайне ДЗ7.

```mermaid
flowchart LR
    client["Клиент"] --> gw["API Gateway"]
    gw --> auth["Auth Service"]
    gw --> job["Job Service"]
    gw --> cand["Candidate Service"]
    gw --> inter["Interaction Service"]
    auth --> authdb[("auth_db")]
    job --> jobdb[("job_db")]
    cand --> canddb[("cand_db")]
    inter --> interdb[("interaction_db")]
```

У каждого сервиса своя база (database-per-service). Условное соответствие частей монолита будущим сервисам:

| Целевой сервис | Что в монолите |
|---|---|
| Auth | регистрация и вход, таблица `users` |
| Job | категории и вакансии, таблицы `categories`, `employers`, `vacancies` |
| Candidate | резюме и профиль, таблицы `applicants`, `resumes`, `work_experience` |
| Interaction | отклики, таблица `applications` |
