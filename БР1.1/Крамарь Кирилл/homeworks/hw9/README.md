# ДЗ9. Документирование сервиса рецептов

Руководство охватывает релиз ДЗ8 на стенде ЛР7. Начните со [схемы сервисов](docs/index.md), [запуска](docs/setup.md), [руководства по Swagger](docs/api.md) или [сценария Postman](docs/postman.md).

Чтобы открыть сайт из папки ДЗ9, выполните:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/mkdocs serve
```

Откройте http://127.0.0.1:8000/. Если этот порт занят приложением, используйте `mkdocs serve -a 127.0.0.1:8009` из того же окружения. Для статической версии выполните `.venv/bin/mkdocs build --strict`. Каталог site содержит готовый сайт.

[Протокол Newman](verification/newman.txt) фиксирует ответы облачного API. Контракты и коллекция для импорта находятся в docs/files.
