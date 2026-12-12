# Мониторинг

## В кластере (ЛР7)

В namespace `monitoring` работают Prometheus, Loki, Grafana, blackbox-exporter, а на каждом узле node-exporter и Promtail (DaemonSet).

| Компонент | Что делает |
|---|---|
| Prometheus | собирает метрики узлов и проверки доступности |
| node-exporter | метрики узлов: процессор, память, диск, сеть |
| blackbox-exporter | проверяет доступность сервисов |
| Promtail и Loki | собирают и хранят логи контейнеров |
| Grafana | дашборд «ЛР7: Мониторинг кластера и приложения» |

Grafana открывается на `http://grafana.localtest.me:8081/` (логин `admin`, пароль в секрете `grafana-admin`). Пароль можно получить командой:

```bash
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.password}' | base64 -d; echo
```

В логах дашборда есть фильтр по namespace.

## На виртуальной машине (ЛР6)

На сервере с docker compose работает тот же набор: Prometheus, Loki, Grafana, Promtail, blackbox-exporter и node-exporter. Дашборд «ЛР6: Мониторинг ВМ и микросервисов» показывает ресурсы машины, доступность сервисов и логи. Правило оповещения «Сервис недоступен» (группа `healthcheck`) отправляет письмо при недоступности сервиса.
