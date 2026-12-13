# Мониторинг

Дашборд Grafana «Rental — мониторинг микросервисов» (ЛР6) работает и в Docker Compose,
и в Kubernetes:

| Блок | Источник |
|---|---|
| Healthcheck всех сервисов: общий статус, плитки, история, время ответа | blackbox-exporter: HTTP `/health`, gRPC `grpc.health.v1`, TCP |
| Ресурсы: CPU, RAM, диск, сеть | node-exporter (на ВМ или DaemonSet на нодах) |
| Логи всех контейнеров с фильтром и поиском | Promtail → Loki |

Алерт «Healthcheck сервиса не проходит» отправляет письма при падении и восстановлении сервиса.
Ошибки приложения (паники, ответы 5xx, ошибки gRPC) уходят в Sentry с тегами `service`,
`grpc.method`, `release`.
