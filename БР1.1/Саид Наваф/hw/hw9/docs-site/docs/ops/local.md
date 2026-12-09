# Локальный запуск

Нужны Docker и Docker Compose. Все команды выполняются в папке `labs/lab4` репозитория.

## Запуск

```bash
docker compose up -d --build
```

Поднимаются два контейнера: `job-search-db` (PostgreSQL 15, порт 5432) и `job-search-api` (порт 8080). Миграции применяются при старте приложения.

## Проверка

```bash
curl -s -o /dev/null -w 'api http=%{http_code}\n' http://localhost:8080/api/v1/categories
```

Ожидается `api http=200`. Документация: `http://localhost:8080/api-docs` (Swagger UI) и `http://localhost:8080/openapi.yaml` (спецификация).

## Настройки

| Переменная | Назначение | Значение в `docker-compose.yml` |
|---|---|---|
| `DATABASE_URL` | подключение к PostgreSQL | `postgres://postgres:postgres@postgres:5432/jobsearch?sslmode=disable` |
| `JWT_SECRET` | ключ подписи токенов | учебное значение для разработки |
| `PORT` | порт приложения | `8080` |
| `ENVIRONMENT` | режим работы | `development` |

!!! warning "Только для разработки"
    Пароли и ключ в `docker-compose.yml` учебные. На сервере и в кластере секреты создаются отдельно и в репозитории не хранятся.

## Тесты и остановка

```bash
go test ./...
docker compose down
```

Для запуска в Postman выберите окружение `Job Search: local`.
