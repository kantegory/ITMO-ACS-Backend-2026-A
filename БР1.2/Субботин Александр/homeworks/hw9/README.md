# ДЗ9: документирование веб-приложения

Документация сервиса аренды недвижимости тремя средствами:

| Что | Где |
|---|---|
| OpenAPI 3.0 (по файлу на сервис + общий для api-gateway) | `docs/openapi/*.yaml` |
| Swagger UI в самом приложении | `https://rental.localtest.me/api-docs` (kind, ЛР7), `http://localhost:8080/api-docs` (compose) |
| Postman: коллекция + окружения local/cloud | `postman/` |
| MkDocs (Material): архитектура, БД, очереди, API, эксплуатация | `mkdocs.yml`, `docs/` |
| Публикация на GitHub Pages | `.github/workflows/docs.yml` |

## Как устроено

Примеры запросов и ответов не пишутся руками, а снимаются с работающего стенда:

```bash
python3 scripts/capture.py https://rental.localtest.me scripts/samples.json   # 41 реальный запрос
python3 scripts/build_openapi.py scripts/samples.json docs/openapi           # нужен PyYAML
python3 scripts/build_postman.py scripts/samples.json postman
```

`capture.py` проходит полный сценарий (регистрация → объявление → бронирование → подтверждение →
отзыв → чат) и ошибочные случаи (400/401/403/404/409/422) и проверяет ожидаемые коды ответа —
так при документировании нашлись два бага сервиса (пустое объявление принималось, даты
бронирования отдавались как `2027-03-10T00:00:00Z`).

## Проверки

```bash
cd docs/openapi && npx @redocly/cli@2 lint *-service.yaml rental-api.yaml --config redocly.yaml
npx newman run postman/rental.postman_collection.json -e postman/cloud.postman_environment.json --insecure
pip install -r requirements.txt && mkdocs serve      # http://127.0.0.1:8000
```

Для публикации на GitHub Pages: Settings → Pages → Source: **GitHub Actions**, затем запуск
workflow «ДЗ9: документация».
