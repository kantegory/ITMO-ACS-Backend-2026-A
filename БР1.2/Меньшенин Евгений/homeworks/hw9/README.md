# ДЗ9: Документирование веб-приложения

## Задача

Задокументировать приложение средствами Postman, OpenAPI/Swagger и MkDocs.

## Ход работы

Канонические OpenAPI 3.0.3 контракты находятся в labs/lab2/openapi. Пути согласованы с фактическим REST API, public servers использует текущий origin. Swagger UI опубликован в gateway на /swagger; внутренние методы выделены в отдельную спецификацию.

Postman collection содержит 19 запросов и 26 assertions: регистрация, вход, профиль, запрет анонимного доступа, ресторан, столик, каталог, бронирование, отзыв и очистка fixture. Уникальные данные и связанные идентификаторы создаются при запуске. Коллекция используется в GitHub Actions против реального API.

MkDocs описывает архитектуру, расширенный и small-vm deploy, CI secrets, monitoring, backup/restore и нагрузочные сценарии. OpenAPI validation, contract checks и строгая сборка сайта пройдены. Исторический локальный H2 прогон отделён от PostgreSQL/Kafka deployment evidence.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Документация, Swagger и acceptance collection подготовлены и проверены. Отчёт отражает фактический результат последнего облачного прогона.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
