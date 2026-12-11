# Restaurant Booking: задания 3.3 и 4

Меньшенин Евгений, БР1.2. Полный стек развёрнут через GitHub Actions на предоставленной ВМ 1 vCPU / 2 GB.

API: [2.56.123.58:30080](http://2.56.123.58:30080), [Swagger](http://2.56.123.58:30080/swagger). Доступ использует HTTP на отдельном порту. Существующий Caddy на 80/443 не перенастраивался.

Последний проверенный [GitHub Actions run](https://github.com/mezhendosina/ITMO-ACS-Backend-2026-A/actions/runs/47495172544): **failure**. Облачный Newman: 19 запросов, 26 assertions, 0 failures; бронирование создано, прочитано и отменено. k6 catalog smoke не выполнил SLO: p95 15.00 с (timeout 15 с), HTTP errors 46.15%, dropped iterations 11; общий RPS 0.839 включает setup/cleanup. Workflow красный из-за порогов нагрузки; rollout и acceptance успешны.

| Работа | Реализация | Фактическая проверка |
| --- | --- | --- |
| ЛР5 | [Ansible](labs/lab5/ansible/site.yml), systemd, K3s | Provisioning через CI на Ubuntu 26.04 |
| ДЗ7 | [Terraform](homeworks/hw7/terraform/main.tf), [дизайн](homeworks/hw9/docs/architecture.md) | Terraform validate пройден; использована существующая ВМ |
| ЛР7 | [Helm](labs/lab7/chart), [monitoring](labs/lab7/monitoring/stack.yaml) | Шесть сервисов, пять PostgreSQL, Kafka и семь monitoring components развёрнуты |
| ДЗ8 | [Workflow](../../.github/workflows/backend-cloud.yml) | SHA images → Ansible → Helm → monitoring → public acceptance и k6 |
| ДЗ9 | [Postman](homeworks/hw9/restaurant-cloud.postman_collection.json), OpenAPI, MkDocs | OpenAPI/contract checks и MkDocs strict пройдены; результат облачного Newman указан выше |
| ДЗ10 | [k6](homeworks/hw10/loadtest/main.js), [SLO](homeworks/hw9/docs/performance.md) | Измерения хранятся отдельно от исторических локальных H2 smoke |
| ЛР8 | HPA, [capture.sh](labs/lab8/capture.sh), Grafana | Наблюдались 2 → 1 → 2 реплики gateway; CPU metrics доступны. Количественный прирост throughput и одинаковые baseline-прогоны до/после не доказаны. |

Evidence: [live-deployment.json](labs/lab7/evidence/live-deployment.json), [cloud-validation.json](homeworks/hw10/evidence/cloud-validation.json). Первоначальные H2 и capacity-preflight проверки сохранены как исторические результаты; они не описывают текущее состояние ВМ.

## Конфигурация малой ВМ

`labs/lab5/ansible/small-vm.yml` явно разрешает ограниченный размер, настраивает 3 GiB disk swap, zswap и K3s без Traefik/ServiceLB. Для Ubuntu 26.04 с одобрения пользователя применяется upstream containerd AppArmor compatibility fix для того же stacked peer. Остальные запреты профиля и kernel restriction сохраняются.

`labs/lab7/chart/values-small-vm.yaml` использует одну реплику каждого сервиса и HPA gateway 1–2. JVM heap 96 MiB; pod request 50m/96Mi, limit 500m/224Mi. Kafka и monitoring получают отдельные CPU reservations. Обновление не создаёт дополнительные application pods, поэтому возможен простой сервиса при rollout. Это учебный single-node контур без межзонной отказоустойчивости.

## Повторная доставка

Push кода/инфраструктуры/тестов в main либо workflow_dispatch запускает доставку. Только изменения документации и отчётов не перезапускают стек. Repository variables: CLOUD_DEPLOY_ENABLED=true, DEPLOY_TARGET=ssh-kubernetes, VM_HOST=2.56.123.58. Secrets: VM_SSH_PRIVATE_KEY и VM_KNOWN_HOSTS. CI key допускает только forced release command; provisioning остаётся привилегированным каналом.

Команды проверки, Grafana через SSH tunnel, backup/restore и расширенный вариант инфраструктуры описаны в [deployment](homeworks/hw9/docs/deployment.md) и [operations](homeworks/hw9/docs/operations.md).

```bash
python -m pip install -r homeworks/hw9/requirements.txt
python homeworks/hw9/sync_docs.py
python homeworks/hw9/validate.py
mkdocs build --strict -f homeworks/hw9/mkdocs.yml
```

PDF-отчёты и исходный текст находятся в каталогах работ. Длительные baseline/stress/soak и количественное сравнение HPA до/после не подменяются smoke-проверкой. Целевые SLO сохраняются даже при ограниченной ёмкости ВМ.
