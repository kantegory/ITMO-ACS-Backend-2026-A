# Тема 4.4: Документирование веб-приложения

Материалы для самостоятельного изучения по теме 4.4. К теме относится **ДЗ9** (документирование микросервисного веб-приложения средствами Postman, OpenAPI/Swagger и MkDocs, срок **19.12.2026**). Порядок чтения — по номерам.

- [01-documentation-basics.md](./01-documentation-basics.md) — зачем документировать микросервисы, Docs-as-Code, как OpenAPI, Postman и MkDocs распределяют роли.
- [02-openapi-and-swagger.md](./02-openapi-and-swagger.md) — спецификация OpenAPI 3.1/3.2, Swagger UI в Express + TypeScript, подходы design-first и code-first, агрегация схем микросервисов.
- [03-postman-documentation.md](./03-postman-documentation.md) — оформление коллекций как документации, Examples, окружения и скрипты, синхронизация с OpenAPI, публикация.
- [04-mkdocs.md](./04-mkdocs.md) — портал документации на MkDocs + Material (с пометкой про MkDocs 2.0 и Zensical), Mermaid-диаграммы, встраивание Swagger, публикация на GitHub/GitLab Pages.
- [05-dz9-walkthrough.md](./05-dz9-walkthrough.md) — пошаговый план выполнения ДЗ9 и структура отчёта.
- [06-examples.md](./06-examples.md) — готовые примеры: `openapi.yaml`, подключение `swagger-ui-express`, `mkdocs.yml` и GitHub Actions workflow для GitHub Pages.

## Связь с ДЗ9

Задание требует задокументировать реализованное в курсе микросервисное веб-приложение тремя инструментами:

1. **OpenAPI / Swagger** — формальный контракт HTTP API всех сервисов и интерактивный Swagger UI (файл 02, примеры в 06).
2. **Postman** — структурированная коллекция запросов с описаниями, примерами ответов и окружениями для проверки сценариев (файл 03).
3. **MkDocs** — единый портал документации проекта (архитектура, схема БД, запуск, деплой, ссылки/встроенные спеки API) (файл 04, примеры в 06).

Файл 05 собирает всё это в план выполнения ДЗ9 и структуру отчёта.

## Актуальные версии и заметки (ноябрь 2026)

- **OpenAPI:** 3.1.x (полная совместимость с JSON Schema 2020-12) и 3.2.x (иерархические теги, стриминг, метод `QUERY`). Для большинства Node.js-инструментов безопасная база — `3.1.0`.
- **Swagger UI для Express:** `swagger-ui-express` 5.x (внутри Swagger UI v5).
- **MkDocs + Material:** `mkdocs-material` переведён в режим поддержки (maintenance mode до мая 2027), несовместим с MkDocs 2.0 — при установке фиксируйте `mkdocs<2` (например, `mkdocs==1.6.1`). Преемник от той же команды — **Zensical** (читает существующий `mkdocs.yml`).

## Статья и примеры кода к курсу

- Статья: [Настраиваем автодокументирование для express-приложений](https://blog.kantegory.me/express-autodoc) — сравнение `swagger-jsdoc`, `routing-controllers` и `tsoa`.
- Пример `swagger-jsdoc` + Swagger UI: [16_express_swagger_example](https://github.com/kantegory/mentoring/tree/master/16_express_swagger_example)
- Пример `routing-controllers` + `routing-controllers-openapi`: [29_express_swagger_routing_controllers_example](https://github.com/kantegory/mentoring/tree/master/29_express_swagger_routing_controllers_example)
- Пример `tsoa`: [30_express_swagger_tsoa_example](https://github.com/kantegory/mentoring/tree/master/30_express_swagger_tsoa_example)
- Пример проектирования API (design-first): [31_api_design_examle](https://github.com/kantegory/mentoring/tree/master/31_api_design_examle)
- Пример документированной коллекции Postman: [24_postman_example](https://github.com/kantegory/mentoring/tree/master/24_postman_example)

## Документация и полезные ссылки

- Спецификация OpenAPI: https://spec.openapis.org/oas/latest.html
- Swagger UI Express: https://github.com/scottie1984/swagger-ui-express
- Redocly CLI (валидация и сборка OpenAPI): https://redocly.com/docs/cli/
- Документация Postman (Documenting APIs): https://learning.postman.com/docs/publishing-your-api/documenting-your-api/
- MkDocs: https://www.mkdocs.org/
- Material for MkDocs: https://squidfunk.github.io/mkdocs-material/
- Zensical: https://zensical.org/
- Mermaid (диаграммы в Markdown): https://mermaid.js.org/
