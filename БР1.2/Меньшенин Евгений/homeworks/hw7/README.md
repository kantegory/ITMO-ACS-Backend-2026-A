# ДЗ7: Технический дизайн облачной инфраструктуры

## Задача

Разработать технический дизайн ресурсов, сетевой связности и отказоустойчивости микросервисного приложения.

## Ход работы

Расширенный дизайн описывает Yandex Compute Cloud, Ubuntu, 8 vCPU, 32 GiB RAM, 100 GiB SSD и single-node K3s. Terraform задаёт ВМ, подсеть, security group и inventory; validate пройден. Новые платные ресурсы не создавались.

Для предоставленного сервера подготовлен и применён отдельный дизайн small-vm. Шесть Ktor-сервисов связаны через Kubernetes DNS; пять PostgreSQL и Kafka имеют собственные PVC. Наружу открыт API NodePort 30080. Monitoring остаётся внутри кластера, доступен администратору через SSH tunnel и port-forward.

Single-node ВМ, local-path PVC и один Kafka broker образуют точки отказа. HPA добавляет поды, но не вычислительные ресурсы ВМ. Расширенный вариант предполагает managed Kubernetes в нескольких зонах, managed PostgreSQL, три Kafka broker и внешние backups. Плановые RPO 24 часа и RTO 2 часа требуют проверки восстановления.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Дизайн и реализованный малый контур описаны отдельно. Ограничения ёмкости и отсутствие межзонной отказоустойчивости указаны явно; плановые SLO не выдаются за достигнутые.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
