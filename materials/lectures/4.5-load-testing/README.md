# Тема 4.5: Нагрузочное тестирование, профилирование и автоскейлинг

Материалы к лекции 30.11.2026. К теме относятся две практические работы: **ДЗ10** (сценарии и профили нагрузочного тестирования, срок **19.12.2026**) и **ЛР8** (нагрузочные испытания облачного кластера, анализ в Grafana, настройка HPA и тюнинг ресурсов, срок **21.12.2026**). Порядок чтения — по номерам.

- [01-load-testing-basics.md](./01-load-testing-basics.md) — виды нагрузочных тестов, метрики производительности (RPS, p95/p99, error rate), формирование SLI/SLO/SLA.
- [02-tools-k6-locust-artillery.md](./02-tools-k6-locust-artillery.md) — выбор инструмента (`k6`, `Locust`, `Artillery`), профили нагрузки, открытая и закрытая модели, `thresholds`, экспорт метрик в Prometheus.
- [03-profiling-and-bottlenecks.md](./03-profiling-and-bottlenecks.md) — анализ узких мест в Grafana, профилирование Node.js (`--cpu-prof`, `--heap-prof`, flamegraph), типовые проблемы Express + TypeORM + PostgreSQL под нагрузкой.
- [04-hpa-and-tuning.md](./04-hpa-and-tuning.md) — практика настройки HPA (`autoscaling/v2`), `behavior` и стабилизация, подбор `requests`/`limits` по реальным замерам.
- [05-dz10-lr8-walkthrough.md](./05-dz10-lr8-walkthrough.md) — пошаговый план ДЗ10 и ЛР8 и структура отчётов.
- [06-examples.md](./06-examples.md) — готовые сценарии для `k6`, `Locust` и `Artillery`, манифест HPA с `behavior`, запуск `k6` с выгрузкой в Prometheus.

## Связь с работами курса

- **ДЗ10 (срок 19.12.2026):** написать сценарии и профили нагрузки для ключевых эндпоинтов микросервисов (`k6`, `Locust` или `Artillery`), определить базовые метрики и целевые SLA/SLO → файлы 01, 02, 05, 06.
- **ЛР8 (срок 21.12.2026):** прогнать эти сценарии по облачному кластеру из ЛР7, разобрать графики ресурсов и отклика в Grafana (из ЛР6), настроить HPA и подобрать `requests`/`limits` → файлы 03, 04, 05, 06 (плюс база по HPA в [4.2-kubernetes/05-autoscaling.md](../4.2-kubernetes/05-autoscaling.md)).

## Актуальные версии (ноябрь 2026)

- **Grafana k6:** 2.4.x
- **Locust:** 2.47.x (Python 3.11+)
- **Artillery:** 2.0.x (Node.js)
- **Kubernetes HPA API:** `autoscaling/v2`

## Документация и полезные ссылки

- Демо-стенд к лекции (k6, Locust, Artillery, HPA, fault injection): [34_load_testing_example](https://github.com/kantegory/mentoring/tree/master/34_load_testing_example)
- Разбор реального кейса оптимизации: [Оптимизация работы эндпоинта](https://blog.kantegory.me/endpoint-optimization)
- Grafana k6: https://grafana.com/docs/k6/latest/
- Locust: https://docs.locust.io/
- Artillery: https://www.artillery.io/docs
- Профилирование Node.js: https://nodejs.org/en/learn/diagnostics/flame-graphs
- Kubernetes Horizontal Pod Autoscaling: https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/
