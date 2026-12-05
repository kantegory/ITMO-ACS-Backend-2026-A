# ДЗ8: CI/CD для облачной инфраструктуры

## Задача

Реализовать автоматизированный pipeline непрерывной интеграции и доставки микросервисного приложения.

## Ход работы

Workflow backend-cloud.yml проверяет OpenAPI, Postman, Ansible, Helm, Terraform, shell, k6 и MkDocs. Шесть Docker-образов собираются на GitHub-hosted runners и публикуются в GHCR с полным SHA. Сборка gateway запускает regression tests shared HTTP client.

Main запускает доставку архива по SSH с pinned host key. CI key ограничен forced command release <SHA> и restrict. Обработчик проверяет пути архива и блокирует параллельные релизы, затем выполняет Ansible, создание секретов, Helm и monitoring. Этот канал provisioning привилегирован; изменение main/workflow должно быть доверенным.

Пайплайн ждёт readiness всех компонентов, затем выполняет Newman и k6 против публичного адреса. Ошибки assertions и SLO делают run неуспешным. Секреты и raw Newman JSON не публикуются. k6 summary очищается от setup_data. Изменения только PDF и документации не вызывают повторный rollout.

Фактические результаты от 05.12.2026: Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны. Пайплайн: https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544. Evidence: labs/lab7/evidence/live-deployment.json и homeworks/hw10/evidence/cloud-validation.json.

## Вывод

Сквозная доставка на реальную ВМ выполнена через GitHub Actions. Статус последнего run и результаты проверок указаны в evidence; успешный rollout не подменяет успешный acceptance или performance test.

Подробная инструкция: [документация](../../homeworks/hw9/docs/index.md).
