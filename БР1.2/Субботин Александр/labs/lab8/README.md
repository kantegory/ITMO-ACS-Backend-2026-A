# ЛР8: нагрузочное тестирование и автоскейлинг

Нагрузка — сценарии k6 из ДЗ10 (`homeworks/hw10/k6`), стенд — кластер ЛР7 (kind).

Отчёт — `ЛР8_Субботин Александр_БР1.2.pdf` (исходник `report/lab8.typ`).

```
k8s/
├── baseline/      # ЛР7 как есть + генератор нагрузки в белом списке rate limit ingress
└── autoscale/     # baseline + HPA (autoscaling/v2) + подобранные requests/limits
grafana/           # дашборд «ЛР8: нагрузка и автоскейлинг» (генератор + JSON)
scripts/load.sh    # прогон профиля k6 с сохранением результатов и состояния HPA
results/           # вывод k6, summary.json, состояние подов/HPA после прогонов
```

```bash
kubectl apply -k k8s/baseline
./scripts/load.sh stress baseline          # results/baseline/
kubectl apply -k k8s/autoscale
./scripts/load.sh stress autoscale         # results/autoscale/
kubectl get hpa -n rental -w               # в соседнем терминале
```

Дашборд: Grafana → «ЛР8: нагрузка и автоскейлинг» (RPS и коды ответа, p50/p95/p99 через
ingress, CPU относительно requests, троттлинг, память, реплики HPA).

## Результаты (stress, ступени до 300 RPS)

| | baseline (ЛР7) | + пул соединений | + ресурсы и HPA |
|---|---|---|---|
| средний RPS | 133 | 170 | 172 |
| пропущено итераций k6 | 10 079 | 326 | 0 |
| ошибки | 2,15% | 0% | 0% |
| p95 чтение / запись | 7,6 с / 6,8 с | 30 / 33 мс | 3,2 / 4,1 мс |
| p95 вход | 1,1 с | 1,4 с | 80 мс |

- **Пул соединений** (код сервисов, `Config.ConfigurePool`): без ограничений `database/sql`
  открывал соединения без счёта (`too many clients already`) и тут же закрывал их — PostgreSQL
  тратил CPU на `fork`. Настраивается `DB_MAX_OPEN_CONNS` / `DB_MAX_IDLE_CONNS` (по умолчанию 10).
- **Ресурсы**: requests по фактическому потреблению (HPA считает проценты от них), limits — запас
  на время реакции HPA; `max_connections=200` под максимум реплик.
- **HPA**: CPU 70%, вверх — +100% / +2 пода за 15 с, вниз — после 2 мин по поду в минуту.
  На spike (10 → 300 RPS за 10 с) user-service вырастает с 2 до 5 подов за минуту; без HPA и с
  исходными лимитами p95 входа — 18,9 с (поды не проходят readiness-пробу под троттлингом).
