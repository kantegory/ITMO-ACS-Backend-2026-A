# ДЗ9. Документация портала вакансий

- `docs/openapi` — контракты шести сервисов из работающего Swagger.
- `Postman.collection.json` — запросы, примеры и сценарий регистрации и входа.
- `Postman.Kubernetes.environment.json` и `Postman.Compose.environment.json` — адреса, переменные и секреты, которые пользователь заполняет локально.
- `mkdocs.yml` — портал документации.

~~~powershell
python -m pip install -r requirements.txt
python -m mkdocs build --strict
python -m mkdocs serve
~~~

Чтобы обновить контракты с учебного кластера, подключи туннель ЛР7 и запусти `python export-api.py http://127.0.0.1:18087`.
