# Документация API и Postman

Публичное API платформы **UnhappyJob** доступно через **API Gateway** (префикс `/v1/*` и `/health`).

## Аутентификация и формат ошибок

- Большинство эндпоинтов защищены **JWT Bearer** токеном, который передаётся в заголовке `Authorization: Bearer <access_token>`.
- Получить токен можно через `POST /v1/auth/register` или `POST /v1/auth/login` (срок действия — 24 часа).
- Поддерживаемые роли пользователей: `job_seeker` (соискатель) и `employer` (работодатель).
- Ошибки возвращаются в едином формате JSON: `{"error": "Описание ошибки"}`.

## Коллекция Postman

В директории `БР1.1/Gordeev_Artem/homeworks/hw9/postman/` (на уровень выше каталога `mkdocs/`: `../postman/`) размещены готовые артефакты для **Postman**:

| Файл | Назначение |
| :--- | :--- |
| `UnhappyJob.postman_collection.json` | Коллекция Postman v2.1.0 с папками по сервисам, E2E-сценарием, тестами и сохранёнными примерами ответов |
| `local.postman_environment.json` | Окружение для локального запуска (`baseUrl = http://localhost:8080`) |
| `cloud.postman_environment.json` | Окружение для облачного кластера (`baseUrl = https://unhappyjob.gortem.ru`) |

**Импорт и запуск:**

1. В Postman выберите **Import** и загрузите `UnhappyJob.postman_collection.json`, а также нужный файл окружения (`local` или `cloud`).
2. Активируйте выбранное окружение в правом верхнем углу.
3. Выполните `Register` или `Login` — Post-response скрипт автоматически сохранит токены и идентификаторы (`accessToken`, `userId`, `companyId`, `resumeId`, `jobId`, `applicationId`) в переменные окружения.

## Интерактивный Swagger UI (OpenAPI)

Интерактивная спецификация также доступна непосредственно на шлюзе по пути `/api-docs` (`https://unhappyjob.gortem.ru/api-docs` или `http://localhost:8080/api-docs`).

<swagger-ui src="./openapi.yaml"/>
