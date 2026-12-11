# ДЗ10: Сценарии нагрузочного тестирования

## Задача

Разработать k6-сценарии ключевых endpoints, профили нагрузки и метрики RPS, p95/p99, error rate и SLO.

## Ход работы

k6 поддерживает catalog, login и booking. Catalog выполняет пять read-запросов; login измеряет bcrypt/JWT; booking создаёт, читает и отменяет бронирования. Setup создаёт собственные данные, teardown удаляет fixture. Секреты setup исключены из сохраняемого summary.

Профили: smoke 1 итерация/с 20 секунд, baseline 10/с 5 минут, load до 30/с, stress до 100/с и soak 10/с 30 минут. Итерация не равна HTTP-запросу: catalog формирует пять запросов. Генератор работает вне ВМ приложения.

Целевые пороги: p95 < 500 ms, p99 < 1000 ms, errors < 1%, checks > 99%, dropped_iterations=0. Цели сохраняются независимо от реальной ёмкости ВМ. Начальная локальная проверка использовала H2 и Kafka disabled; облачная — PostgreSQL и работающий Kafka.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Профили и измеряемые SLO определены. Результаты реального малого контура сохранены без вымышленных показателей; smoke не заменяет длительные baseline/stress/soak испытания.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
