# ЛР7: Облачное развёртывание веб-приложения

## Задача

Настроить Kubernetes-развёртывание микросервисного приложения согласно техническому дизайну.

## Ход работы

Helm фактически разворачивает API gateway, identity, restaurant, availability, booking и feedback; пять PostgreSQL StatefulSet и Kafka KRaft. Все БД и брокер используют persistent volumes. Small-vm профиль сохраняет полный набор компонентов с меньшими ресурсами и без дополнительных реплик БД.

API доступен по http://2.56.123.58:30080, Swagger по /swagger. Caddy на 80/443 не перенастраивался. Этот адрес использует HTTP; TLS не заявляется. Пароли, JWT и service token генерируются в Kubernetes Secrets, приложения запускаются без root и без service account token.

Установлены Prometheus, Grafana, Loki, Alloy, node-exporter, kube-state-metrics и blackbox-exporter. Проверены Grafana database health, наличие log labels Loki и Prometheus targets. Административные endpoints не публикуются наружу. При обновлении maxSurge=0 ограничивает временный расход памяти, допуская простой сервиса.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Полный набор компонентов развёрнут через GitHub Actions. Эксплуатационная готовность подтверждается readiness и сквозным сценарием в evidence; производительность оценивается отдельно.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
