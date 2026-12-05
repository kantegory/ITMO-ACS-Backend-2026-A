# ЛР7: Облачное развёртывание веб-приложения

## Задача

Настроить облачное развёртывание и оркестрацию микросервисного приложения согласно техническому дизайну ДЗ7.

## Ход работы

Helm chart в lab7/chart описывает шесть Deployment и Service, пять PostgreSQL StatefulSet и Kafka StatefulSet с PVC. Для приложений настроены startup/readiness/liveness probes, requests/limits, PDB и HPA. Контейнеры приложений запускаются без root.

Пароли и токены создаёт scripts/create-secrets.sh; повторный запуск сохраняет существующие значения. deploy.sh требует явного контекста Kubernetes и SHA опубликованных образов. Helm ожидает rollout и использует atomic rollback при ошибке установки.

Ingress включает TLS для API/Swagger/health; метрики не включены в публичные маршруты. Monitoring включает Grafana, Prometheus, Loki, Alloy, node-exporter, blackbox и kube-state-metrics. Инструкция описывает bootstrap, приватный GHCR, DNS и сертификат.

Все шесть сервисов собраны; Helm и Kubernetes schema validation пройдены. На предоставленной ВМ Ubuntu 26.04 обнаружены 1 vCPU, 2 GB RAM и Caddy на 80/443. Пользователь сохранил этот размер и ограничил работу выполнимыми проверками. Приложение, PostgreSQL/Kafka и monitoring не запускались.

## Вывод

Комплект для развёртывания и выполнимые проверки готовы. Фактическое облачное развёртывание в выбранном ограниченном режиме не выполнялось; ЛР7 целиком не подтверждена.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
