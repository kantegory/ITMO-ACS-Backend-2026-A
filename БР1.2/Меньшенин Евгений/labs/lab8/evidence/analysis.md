# Анализ панелей Grafana

Источник: dashboard Restaurant cloud and autoscaling, Prometheus query_range за 30 минут, шаг 30 секунд. JSON содержит исходные выражения и samples; PNG построен по тем же данным. Это экспорт данных панелей, а не screenshot интерфейса.

![Ресурсы и HPA](resource-graphs.png)

| Наблюдение | Результат |
| --- | --- |
| CPU ВМ | 41.35–100%; длительные участки насыщения единственного CPU |
| Использование RAM | 66.12–83.69% по node_memory_MemAvailable; отдельно наблюдались swap и memory pressure |
| HPA gateway | 2 → 1 → 2 реплики; масштабирование не добавляет CPU самой ВМ |
| Gateway p95 панели | До 30 с по histogram_quantile за 2 минуты; этот ряд включает health-трафик |
| Финальный k6 | p95 около 15 с при timeout 15 с, HTTP errors 46.15%, 11 dropped iterations |

Интервал включает rollout, прогрев и два smoke-прогона. Пропуски samples при перезапуске scrape не интерполируются. Два ряда RAM соответствуют смене scrape address node-exporter с публичного IP на private CNI bridge. Старые samples не означают, что публичный порт остаётся открыт.

Основное наблюдаемое ограничение — насыщение CPU в сочетании с paging. Read-ahead исходно составлял 8192 KiB; он уменьшен до 128 KiB, включён zswap. Лимиты Grafana и Alloy увеличены после измеренной конкуренции за память; CPU reservations Kafka и monitoring повышены в пределах allocatable CPU. Приложения используют heap 96 MiB и обновляются без surge pods. После rollout все поды ready и имеют 0 restarts, однако целевые SLO под нагрузкой не достигнуты.

Данные не являются контролируемым сравнением одного профиля до/после: менялись release и фаза прогрева. Доказательств прироста throughput от HPA и результатов длительных baseline/stress/soak нет. Gateway histogram и k6 имеют разные интервалы и состав запросов; для SLO используется load-фаза k6.
