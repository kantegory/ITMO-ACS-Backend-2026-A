# ЛР8: Нагрузочное тестирование и автоскейлинг

## Задача

Проверить развёрнутое приложение под нагрузкой, проанализировать ресурсы и настроить HPA и requests/limits.

## Ход работы

Small-vm использует HPA gateway: 1–2 реплики, CPU 80% от request 50m. Остальные сервисы имеют одну реплику. JVM heap ограничен 96 MiB; pod request 96 MiB, limit 224 MiB. Requests Kafka и monitoring повышены в пределах доступного CPU после измеренного медленного старта.

Во время запуска наблюдались высокая memory pressure и повторное чтение executable pages. По измерениям увеличены memory limits Grafana/Alloy, уменьшена частота probes, включены zswap и bounded read-ahead. RollingUpdate без дополнительных подов снижает пиковый расход памяти. Эти изменения адресуют стартовый режим; строгие latency SLO оцениваются отдельно.

Наблюдаемость включает CPU/RAM ВМ и подов, health, RPS/latency, HPA, throttling и логи. Наблюдались 2 → 1 → 2 реплики gateway; CPU metrics доступны. Количественный прирост throughput и одинаковые baseline-прогоны до/после не доказаны. Один CPU остаётся общим пределом для реплик. Доказательство scale-out не означает прирост общей вычислительной мощности или успешное scale-in.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

HPA и наблюдаемость работают на реальном кластере. Измеренные ограничения малой ВМ и непроведённые длительные сравнения перечислены явно; наличие конфигурации не подменяет эксперимент.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).

## Графики и анализ

![Ресурсы и HPA](evidence/resource-graphs.png)

[Измерения и ограничения сравнения](evidence/analysis.md).
