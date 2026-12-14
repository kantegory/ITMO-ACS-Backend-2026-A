# ДЗ9. Документирование веб-приложения

Приложение бронирования столиков. Публичный контракт охватывает 38 операций API Gateway. Источник схем — `docs/openapi.yaml`. Страницы MkDocs описывают сервисы, базы, RabbitMQ, запуск, авторизацию и сквозной сценарий. Диаграммы Mermaid редактируются в `docs/architecture.md` и `docs/data.md`.

## Как открыть документацию

Из каталога `homeworks/hw9` нужны Node.js 24 и Python 3.11 или новее.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
npm ci
npm run prepare:docs
npm run lint:api
mkdocs build --strict
mkdocs serve -a 127.0.0.1:8009
```

- Портал — [http://127.0.0.1:8009/](http://127.0.0.1:8009/).
- Swagger UI — [http://127.0.0.1:8009/api-docs/](http://127.0.0.1:8009/api-docs/).
- API учебного сервера — [https://31-76-75-202.sslip.io/health](https://31-76-75-202.sslip.io/health).

Встроенная страница Swagger UI использует тот же OpenAPI-файл. Метод **GET /health → Try it out → Execute** можно проверить без токена.

## Коллекция Postman

| Файл | Назначение |
| --- | --- |
| [restaurant-booking.postman_collection.json](postman/restaurant-booking.postman_collection.json) | Справочник методов по сервисам, реальные примеры и две папки для прогона |
| [cloud.postman_environment.json](postman/cloud.postman_environment.json) | HTTPS-адрес учебного сервера |
| [local.postman_environment.json](postman/local.postman_environment.json) | Адрес локального Compose |

Для безопасной проверки используйте папку «Публичная проверка» или `npm run postman -- cloud public`. Для сквозного прогона выберите папку «Сценарий бронирования» и заполните `adminPassword` локальным значением. Подробности и команда для Newman есть на [странице Postman](docs/postman.md).

## Публикация

**GitHub Pages.** Для первого размещения на своём форке соберите сайт указанными выше командами. Если форк использует remote `origin`, из этого каталога выполните `mkdocs gh-deploy --remote-name origin --remote-branch hw9-pages`. Команда собирает сайт и отправляет сгенерированные файлы в отдельную ветку. В настройках Pages выберите **Deploy from a branch → hw9-pages → / (root)**, затем проверьте опубликованный адрес и страницу `/api-docs/`. Если Pages уже используется для другой работы, сначала проверьте, где размещён существующий сайт. [Настройка источника GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

**Postman.** Импортируйте чистый экспорт коллекции, откройте её **Overview → View complete documentation → Publish**. При публикации используйте коллекцию без сохранённых секретов. Полученную ссылку и адрес Pages добавьте в отчёт после проверки. [Публикация документации в Postman](https://learning.postman.com/docs/publishing-your-api/publishing-your-docs).
