# CarpetShop · Документация ДЗ9

Для просмотра готовой сборки на этом компьютере откройте serve.cmd и перейдите по адресу http://127.0.0.1:18919/swagger/. Для удаления локальных контейнеров и временной базы выполните python demo.py stop. На порту 18919 доступны документация и локальный шлюз. Порт 18909 предназначен для отдельного тестового API.

## Сборка из исходников

В каталоге hw9 с Python 3.13, Node.js и npm выполните в PowerShell

```powershell
python -m pip install mkdocs==1.6.1 PyYAML
python -m pip install --target .docdeps openapi-spec-validator==0.9.0
npm.cmd install --prefix .docui --ignore-scripts --no-audit --no-fund swagger-ui-dist@5.36.0
python -X utf8 extract.py
python -X utf8 generate_api.py
python -m mkdocs build --strict
python demo.py
```

Генератор проверяет последовательность маршрутов по contract-routes.txt. При изменении маршрутов сначала проверьте соответствие названий, ответов и параметров в generate_api.py. Поля запросов извлекаются из DTO контроллеров. Ответы описаны по основным полям. Каждая спецификация проходит структурную проверку OpenAPI. Она не заменяет тестирование запросов.

В Swagger UI выберите публичный API или один из шести компонентов. Статические ресурсы загружаются локально. Для публичного API доступны Try it out и Execute. Для отдельного сценария используйте [Postman](postman/README.md).


## Локальный стенд

Нужен Docker Desktop с образами ДЗ8 (сборка из ../hw8/app командой docker compose -f compose.build.yaml build), postgres:16, rabbitmq:3.13-management и nginx:1.27-alpine. Данные PostgreSQL временные и исчезают после остановки контейнера. Для полного сброса стенда используйте python demo.py stop.

Для повторной проверки HEAD из PowerShell в hw9 выполните

    Get-Content -Raw head.test.mjs | docker exec -i carpetshop-hw9-demo-identity-service-1 node --input-type=module -

Тест создаёт и удаляет временного пользователя. Ожидаемые коды 200, 403, 403 и 404.
