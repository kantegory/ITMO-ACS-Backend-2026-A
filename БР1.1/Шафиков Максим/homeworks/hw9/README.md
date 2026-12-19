# ДЗ9. Документирование Job Search API

- OpenAPI приложения находится в `../../labs/lab1/openapi.yaml`. MkDocs подключает его через хук без отдельной копии в репозитории.
- Коллекция и два окружения Postman находятся в `docs/assets/`.
- Сборка портала и порядок публикации приведены ниже.

## Проверки

Выполнить из каталога `homeworks/hw9`:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
mkdocs build --strict
mkdocs serve
```

Для проверки OpenAPI и сквозного сценария:

```bash
npx @redocly/cli lint ../../labs/lab1/openapi.yaml

npx newman run docs/assets/jobsearch.postman_collection.json \
  -e docs/assets/local.postman_environment.json --iteration-count 2
```

Перед Newman запустить Job Search API с тестовой PostgreSQL. Чтобы указать другой тестовый адрес, добавить `--env-var base_url=http://127.0.0.1:8080/v1`.