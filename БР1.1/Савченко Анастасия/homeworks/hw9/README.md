# ДЗ9. Документирование веб-приложения

Сайт документации: https://gppovrm.github.io/ITMO-ACS-Backend-2026-A/

Документация Postman: https://documenter.getpostman.com/view/60808176/2sBYPy1B8z

## Состав

| Что | Где |
|---|---|
| OpenAPI 3.1, по файлу на сервис | `labs/lab4/api-gateway/openapi/{auth,restaurant,booking}.yaml` |
| настройки линтера Redocly | `labs/lab4/api-gateway/openapi/redocly.yaml` |
| Swagger UI на шлюзе | `labs/lab4/api-gateway/src/index.ts`, путь `/api-docs` |
| Postman-коллекция и окружения | `homeworks/hw9/postman` |
| портал MkDocs | `homeworks/hw9/mkdocs.yml`, `homeworks/hw9/docs` |
| демо-данные | `homeworks/hw9/seed.sql` |
| публикация на GitHub Pages | `.github/workflows/docs.yml` |

## Проверки

```bash
cd labs/lab4/api-gateway/openapi && npx @redocly/cli@2.89.0 lint
cd homeworks/hw9 && cp ../../labs/lab4/api-gateway/openapi/*.yaml docs/api/ && mkdocs build --strict
cd homeworks/hw9/postman && npx newman@6.2.1 run restaurant-booking.postman_collection.json -e local.postman_environment.json --env-var password=...
```

## Отчёт

`ДЗ9_Савченко Анастасия_БР1.1.pdf`
