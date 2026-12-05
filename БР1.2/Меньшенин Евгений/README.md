# Restaurant Booking: задания 3.3 и 4

Меньшенин Евгений, БР1.2. Реализация использует существующие Kotlin/Ktor-микросервисы из `labs/lab2`.

| Работа | Реализация | Статус проверки |
| --- | --- | --- |
| ЛР5 | [Ansible](labs/lab5/ansible/site.yml), systemd, K3s | Linux syntax-check пройден; preflight остановил 1 vCPU до изменений хоста |
| ДЗ7 | [Terraform](homeworks/hw7/terraform/main.tf), [дизайн](homeworks/hw9/docs/architecture.md) | terraform validate пройден; ресурсы не создавались |
| ЛР7 | [Helm](labs/lab7/chart), [monitoring](labs/lab7/monitoring/stack.yaml), [инструкция](homeworks/hw9/docs/deployment.md) | Helm/schema проверки пройдены; запуск исключён согласованным лимитом ВМ |
| ДЗ8 | [GitHub Actions](../../.github/workflows/backend-cloud.yml) | Actionlint пройден; GitHub/cloud run ожидает настройку environment |
| ДЗ9 | [Postman](homeworks/hw9/restaurant-cloud.postman_collection.json), OpenAPI, MkDocs | 19 запросов, 26 assertions; MkDocs strict пройден |
| ДЗ10 | [k6](homeworks/hw10/loadtest/main.js), [SLO и профили](homeworks/hw9/docs/performance.md) | Все три smoke workload пройдены локально |
| ЛР8 | HPA в Helm, [capture.sh](labs/lab8/capture.sh), Grafana | На ВМ 1 vCPU / 2 GB не запускались; только конфигурация и проверка схем |

PDF-отчёты и исходный текст находятся в каталогах каждой работы. В отчётах явно указан статус фактического выполнения. Результаты локальной проверки: [local-validation.json](homeworks/hw10/evidence/local-validation.json). Локальное окружение использовало H2 и Kafka disabled; эти результаты не подтверждают работу PostgreSQL/Kafka в Kubernetes.

## Документация

Из этой директории:

```bash
python -m pip install -r homeworks/hw9/requirements.txt
python homeworks/hw9/sync_docs.py
python homeworks/hw9/validate.py
mkdocs serve -f homeworks/hw9/mkdocs.yml
```

Сайт содержит команды Terraform/Ansible, bootstrap секретов, установку monitoring, TLS, CI/CD, backup/restore и план облачных нагрузочных прогонов. До cloud deploy указать аккаунт/проект, адрес ВМ или kubeconfig, домен и способ доступа runner к Kubernetes API.

## Локальная API-проверка

Для работающего API:

```bash
newman run homeworks/hw9/restaurant-cloud.postman_collection.json
BASE_URL=http://127.0.0.1:8080 PROFILE=smoke WORKLOAD=catalog k6 run homeworks/hw10/loadtest/main.js
```

Для проверки кластера после развёртывания повторить Postman и три smoke workload, затем выполнить baseline/load/soak из внешнего генератора. Измеренные cloud результаты нужно добавить к отчётам ЛР7/ЛР8 после этих прогонов.

## Согласованный режим целевой ВМ

Пользователь предоставил `root@2.56.123.58` и выбрал сохранить 1 vCPU / 2 GB RAM, выполнив только доступные проверки. На ВМ Ubuntu 26.04 установлена изолированная среда Ansible в `/opt/restaurant-validation/venv`. Linux syntax-check пройден; check mode остановлен защитой ёмкости до изменения системной конфигурации (changed=0, failed=1). Это не проверка идемпотентности развёрнутого кластера. Caddy продолжает работать с прежним PID; K3s и полный стек не устанавливались.

Результаты: [Ansible](labs/lab5/evidence/target-ansible-checks.json), [параметры ВМ](labs/lab5/evidence/target-vm-inspection.json). Облачный rollout, Grafana под нагрузкой, HPA и сквозной CI/CD не подтверждены и не выдаются за выполненные лабораторные испытания.
