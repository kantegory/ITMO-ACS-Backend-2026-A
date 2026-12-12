# ЛР8. Нагрузочное тестирование и автоскейлинг

Нагрузочные испытания сервиса job-search-api в кластере k3d, расширение мониторинга, тюнинг requests, limits и HPA. Отчёт: `ЛР8_Саид Наваф_БР1.1.pdf`.

## Состав

| Путь | Назначение |
|---|---|
| `monitoring/01-prometheus.yaml` | Prometheus: сбор метрик контейнеров (cAdvisor), приём результатов k6, права доступа |
| `monitoring/05-kube-state-metrics.yaml` | метрики requests, limits и HPA |
| `monitoring/dashboard-lab8.json` | дашборд Grafana «ЛР8: Нагрузка и автоскейлинг» |
| `k8s/before`, `k8s/after` | requests и limits API и PostgreSQL, HPA: исходные и новые значения |
| `db/indexes.sql`, `db/indexes-drop.sql` | индексы под запросы списков и их удаление |
| `k6/` | сценарии нагрузки из ДЗ10 с отправкой результатов в Prometheus |
| `scripts/` | запуск прогонов, сбор ресурсов, применение конфигураций |
| `results/` | таблицы прогонов, нагрузка подов и HPA, пробы, логи |
| `screenshots/` | скриншоты Grafana из отчёта |

## Порядок

```bash
scripts/install-k6.sh
scripts/apply-monitoring.sh
scripts/apply-tuning.sh before
scripts/campaign.sh before stress spike
scripts/apply-tuning.sh after
scripts/campaign.sh after stress spike
scripts/ab-test.sh
scripts/beforeidx.sh
```

`campaign.sh` перед каждым прогоном ждёт возврата HPA к минимуму реплик и в конце выводит ссылки Grafana на интервалы прогонов. `ab-test.sh` и `beforeidx.sh` очищают тестовые данные в базе (пользователи `@loadtest.local`), выполняют прогоны матрицы 2×2 и возвращают новую конфигурацию.

Запускать нужно из копии в обычной папке (например `~/lab8`): k6 не находит модули в путях с кириллицей и пробелами.

## Состояние кластера после работы

Применена конфигурация `k8s/after`, созданы индексы из `db/indexes.sql`, работает расширенный мониторинг. Откат ресурсов: `scripts/apply-tuning.sh before`, индексов: `db/indexes-drop.sql`.
