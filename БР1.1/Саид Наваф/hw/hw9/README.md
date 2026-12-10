# ДЗ9. Документирование веб-приложения

Документация сервиса поиска работы job-search-api тремя инструментами. Отчёт: `ДЗ9_Саид Наваф_БР1.1.pdf`.

| Инструмент | Где лежит |
|---|---|
| OpenAPI и Swagger UI | `labs/lab4/internal/docs/openapi.yaml`, страница `/api-docs` и файл `/openapi.yaml` в приложении |
| Postman | `hw/hw9/postman`: коллекция, два окружения, записанные ответы |
| MkDocs | `hw/hw9/docs-site`: сайт Material for MkDocs, публикуется на GitHub Pages |
| Скрипты | `hw/hw9/scripts`: `capture_responses.py` (запись реальных ответов), `build_postman.py` (сборка коллекции) |

## Сайт документации

```bash
cd docs-site
pip install -r requirements.txt
mkdocs serve
```

Проверка сборки: `mkdocs build --strict`. Спецификация для страницы «Публичный контракт» копируется из `labs/lab4/internal/docs/openapi.yaml` хуком `hooks/copy_spec.py`, второй копии в репозитории нет.

## Ограничения

- Реализован один сервис (монолит из ЛР4); четыре микросервиса и брокер сообщений из ДЗ4 и ДЗ7 описаны на сайте как проект.
- Методы `GET /api/v1/applications`, `GET /api/v1/employer/applications` и `PATCH /api/v1/applications/{id}/status` в приложении являются заглушками.
- В приложении нет единого формата ошибок; это отражено в спецификации и на странице «Ошибки и заглушки».
- Кнопка Try it out работает только на странице `/api-docs` приложения.
