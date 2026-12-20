# ДЗ9 — Документирование приложения
**Бородин Максим, БР1.1**

Документация сервиса бронирования столиков из [ЛР2](../../labs/lab2/).

## OpenAPI и Swagger UI

[Общая схема OpenAPI 3.1](docs/openapi.yaml) описывает 15 операций шлюза, 2 внутренних запроса к сервису ресторанов и 3 технических маршрута. В образ шлюза входят схема и Swagger UI.

```bash
cd ../../labs/lab2
docker compose up -d --build
```

Открыть [Swagger UI](http://127.0.0.1:8080/api-docs/) и выполнить `GET /restaurants` через **Try it out**. Для защищённых запросов передать токен из `POST /login` в **Authorize**.

## Postman

Импортировать [коллекцию](docs/postman/booking.postman_collection.json) и окружение [local](docs/postman/local.postman_environment.json) или [cloud](docs/postman/cloud.postman_environment.json). В коллекции 24 примера ответов с локального стенда. Вместо действующего JWT сохранена переменная.

На пустой базе сначала [подготовить администратора](docs/local.md). Если в каталоге уже есть ресторан со столиком на двоих, достаточно папки `E2E`. Скрипты создают пользователя и сохраняют токен, ID столика и брони.

В [коллекции ЛР2](../../labs/lab2/postman_collection.json) дату тоже заменил на завтрашнюю. Для входа нужны те же переменные тестового администратора.

## MkDocs

Из `homeworks/hw9` выполнить

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
mkdocs build --strict
mkdocs serve
```

На [портале](http://127.0.0.1:8000/) есть [схема сервисов](screenshots/architecture.png) и диаграмма БД на Mermaid, описание событий Kafka, запуск, развёртывание и мониторинг. Плагин `mkdocs-swagger-ui-tag` встраивает ту же схему API.

Для ручной публикации в своём репозитории выбрать **Settings → Pages → GitHub Actions** и запустить [Документация ЛР2](../../../../.github/workflows/docs.yml) на ветке `main` владельца `100bench`. Сайт и документация Postman публично не размещались.

## Локальная проверка

```bash
npx @redocly/cli lint docs/openapi.yaml
npx newman run docs/postman/booking.postman_collection.json \
  -e docs/postman/local.postman_environment.json --folder E2E
```

Сборка MkDocs прошла в строгом режиме. Redocly подтвердил валидность схемы и выдал три предупреждения — о поле лицензии и об отсутствии ответов 4xx у двух списков. Обработчики этих списков не возвращают клиентских ошибок. В Swagger UI [запрос каталога](screenshots/gateway.png) вернул `200`. Newman прошёл 29 проверок полной коллекции, включая 12 проверок E2E с конфликтом времени и отменой брони.
