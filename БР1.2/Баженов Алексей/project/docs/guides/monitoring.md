# Мониторинг и логи

Всё в namespace `monitoring`.

| Компонент | Назначение |
|---|---|
| Prometheus | сбор метрик; jobs: `prometheus`, `node-exporter`, `service-health` (blackbox) |
| Grafana | дашборды (секрет `grafana-admin`) |
| Loki + Promtail | сбор и хранение логов подов (метки `namespace`, `pod`, `container`) |
| node-exporter | метрики узлов (DaemonSet) |
| blackbox-exporter | probe `/health` 5 сервисов (module `http_health`) |

## Проверка

```bash
kubectl -n monitoring get pods
# Prometheus targets — все UP (7/7):
kubectl -n monitoring port-forward svc/prometheus 9090:9090 &
curl -s http://127.0.0.1:9090/api/v1/targets | grep -o '"health":"[a-z]*"' | sort | uniq -c

# Логи из Loki:
kubectl -n monitoring port-forward svc/loki 3100:3100 &
curl -s "http://127.0.0.1:3100/loki/api/v1/labels"
```

## Алерты и health

- `/health` у gateway и 4 сервисов — `{"status":"ok", ...}`.
- blackbox job `service-health` опрашивает `/health` через FQDN
  (`*.<ns>.svc.cluster.local`), метрика `probe_success`.
- Promtail читает `/var/log/pods/*/*/*.log`, regex по `filename`:
  `namespace`, `pod`, `container`.

Подробнее: [project/k8s/05-monitoring.yaml](https://github.com/Nillkiga/ITMO-ACS-Backend-2026-project/blob/main/project/k8s/05-monitoring.yaml).
