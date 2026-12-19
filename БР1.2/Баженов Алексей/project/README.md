# Документация проекта

Всё по микросервисному приложению **Restaurant Booking**: от архитектуры до
развёртывания в Kubernetes.

Начни с [архитектуры](reports/architecture-and-services.md), если открываешь проект впервые.

---

## 📚 Документы

### Основы

| Документ | О чём |
|---|---|
| [**Архитектура и сервисы**](reports/architecture-and-services.md) | микросервисы, общение, Docker, Compose, конфигурация, секреты, nginx, healthcheck |

### Инфраструктура

| Документ | О чём |
|---|---|
| [**Автоматизация настройки сервера**](reports/server-automation-settings.md) | Ansible: инвентарь, роли, плейбуки, идемпотентность, ошибки |
| [**Мониторинг и логи**](reports/monitoring-and-logs.md) | Prometheus, Grafana, Loki, Promtail, exporters, алерты, Sentry |
| [**CI/CD и автодеплой**](reports/ci-cd-autodeploy.md) | GitHub Actions, SSH-секреты, ключи, пайплайн (ДЗ6, Compose) |

### Облако и оркестрация

| Документ | О чём |
|---|---|
| [**Технический дизайн облака**](reports/cloud-technical-design.md) | архитектура в облаке, ресурсы, сеть, отказоустойчивость, RPO/RTO, стоимость |
| [**Развёртывание в Kubernetes**](reports/kubernetes-deployment.md) | k3d, манифесты, PVC, HPA, бэкапы, все команды и ошибки |
| [**CI/CD для облака**](reports/ci-cd-cloud.md) | GHCR, kustomize, rollout, автодеплой в кластер, откат |

### Оформление

| Документ | О чём |
|---|---|
| [**Отчёты и шаблоны**](reports/reports-and-templates.md) | правила сдачи, структура отчёта, чек-листы, титул |

---

## 🗺️ С чего начать

```
Первый раз в проекте?
  └─► Архитектура и сервисы
        └─► Автоматизация настройки сервера
              ├─► Мониторинг и логи
              └─► CI/CD и автодеплой
                    └─► Развёртывание в Kubernetes
```

**По задаче:**

| Хочу | Читать |
|---|---|
| Понять, как устроено приложение | [Архитектура](reports/architecture-and-services.md) |
| Настроить сервер с нуля | [Ansible](reports/server-automation-settings.md) |
| Поднять Grafana и смотреть метрики | [Мониторинг](reports/monitoring-and-logs.md) |
| Настроить автодеплой | [CI/CD](reports/ci-cd-autodeploy.md) |
| Настроить CI/CD для кластера | [CI/CD для облака](reports/ci-cd-cloud.md) |
| Запустить в Kubernetes | [Kubernetes](reports/kubernetes-deployment.md) |
| Спроектировать облако | [Дизайн](reports/cloud-technical-design.md) |
| Сдать отчёт | [Отчёты](reports/reports-and-templates.md) |

---

## ⚡ Быстрый старт

### Локально (Docker Compose)

```bash
cd /opt/myproject/project
./scripts/init-env.sh          # создаст .env со случайными секретами
docker compose up -d
docker compose ps
./scripts/healthcheck.sh
curl -i http://127.0.0.1:8010/health
```

### В Kubernetes (k3d)

```bash
k3d cluster create restaurant-booking \
  --api-port 6445 \
  -p "127.0.0.1:8010:8000@loadbalancer" \
  --agents 1 \
  --k3s-arg "--disable=traefik@server:0"

cd /opt/myproject/project
docker compose build
k3d image import restaurant-booking-*:latest -c restaurant-booking

kubectl create namespace restaurant
kubectl -n restaurant create secret generic app-secrets \
  --from-env-file=.env --dry-run=client -o yaml | kubectl apply -f -

kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/02-databases.yaml
kubectl apply -f k8s/03-services.yaml
kubectl apply -f k8s/04-gateway.yaml

curl -i http://127.0.0.1:8010/health
```

### Настроить сервер через Ansible

```bash
cd /opt/myproject/project
ansible-playbook -i inventory/hosts.yml playbooks/setup.yml --check --diff
ansible-playbook -i inventory/hosts.yml playbooks/setup.yml
```

---

## 🏗️ Структура проекта

```
ITMO-ACS-Backend-2026-project/
├── project/                    # всё приложение и инфраструктура
│   ├── docker-compose.yaml
│   ├── gateway/                # API gateway
│   ├── services/               # 4 микросервиса
│   │   ├── auth-user-service/
│   │   ├── restaurant-service/
│   │   ├── reservation-service/
│   │   └── review-service/
│   ├── monitoring/             # конфиги Prometheus, Loki, Promtail, Grafana
│   ├── scripts/                # healthcheck.sh, init-env.sh
│   ├── k8s/                    # манифесты Kubernetes
│   ├── roles/                  # Ansible-роли
│   ├── playbooks/              # Ansible-плейбуки
│   ├── inventory/              # Ansible-инвентарь
│   ├── group_vars/             # Ansible-переменные
│   ├── .env.example            # шаблон переменных
│   └── .env.ci                 # переменные для CI
├── reports/                    # документация и отчёты
├── archive/                    # переписанные версии (ДЗ6, Compose-деплой)
└── .github/workflows/          # CI/CD
```

---

## 🔑 Основные понятия

| Термин | Где читать |
|---|---|
| **Микросервисы, database per service** | [Архитектура §2](reports/architecture-and-services.md#2-почему-микросервисы) |
| **Docker Compose, healthcheck, тома** | [Архитектура §5](reports/architecture-and-services.md#5-docker-и-docker-compose) |
| **Секреты и `.env`** | [Архитектура §6](reports/architecture-and-services.md#6-конфигурация-и-секреты) |
| **Идемпотентность Ansible** | [Ansible §1](reports/server-automation-settings.md#1-зачем-это-нужно) |
| **Pull-модель Prometheus** | [Мониторинг §4](reports/monitoring-and-logs.md#4-теория-prometheus) |
| **Blackbox-паттерн** | [Мониторинг §4.4](reports/monitoring-and-logs.md#44-blackbox-паттерн) |
| **LogQL** | [Мониторинг §5](reports/monitoring-and-logs.md#5-теория-loki-и-logql) |
| **Stateless vs stateful** | [Дизайн §3](reports/cloud-technical-design.md#3-stateless-и-stateful) |
| **RPO / RTO** | [Дизайн §6](reports/cloud-technical-design.md#rpo-и-rto) |
| **HPA** | [Дизайн §7](reports/cloud-technical-design.md#7-масштабирование) |
| **PVC и local-path** | [Kubernetes §13.1](reports/kubernetes-deployment.md#131-почему-pvc-удалять-вместе-с-pv) |
| **Registry, kustomize, rollout, откат** | [CI/CD для облака](reports/ci-cd-cloud.md) |

---

## ⚠️ Важные предупреждения

- **`.env` никогда не коммитится.** Реальные секреты живут только на сервере.
- **Порты `8001–8004` на хосте** — только для Swagger, снаружи не нужны.
- **Grafana и Prometheus** опубликованы на `127.0.0.1` — доступ только через
  SSH-туннель.
- **`k3d cluster delete`** стирает данные PVC.
- **`make ping`** использует `inventory/hosts.yml` (удалённый сервер), для
  локальной ВМ — `-i inventory/vm-local.yml`.
- **Не запускай одновременно** Compose-стек и k3d-кластер на 8 ГБ RAM.

---

## 📦 Технологии

| Слой | Технологии |
|---|---|
| Приложение | Node.js 20, TypeScript, Express, `routing-controllers`, TypeORM |
| Данные | PostgreSQL 16, RabbitMQ 3 |
| Контейнеры | Docker, Docker Compose |
| Автоматизация | Ansible (роли, плейбуки, Jinja2) |
| Мониторинг | Prometheus, Grafana 10.4, Loki, Promtail, node-exporter, blackbox-exporter |
| Оркестрация | Kubernetes (k3d / K3s) |
| CI/CD | GitHub Actions, `appleboy/ssh-action`, GHCR, kustomize |
| Reverse proxy | Nginx |

---

## 📄 Отчёты

| Задание | Файл |
|---|---|
| Ansible | [`Отчет_ЛР5_Ansible.docx`](reports/Отчет_ЛР5_Ansible.docx) |
| Мониторинг | [`Отчет_ЛР6_Мониторинг.docx`](reports/Отчет_ЛР6_Мониторинг.docx) |
| Kubernetes | [`Отчет_ЛР7_Kubernetes.docx`](reports/Отчет_ЛР7_Kubernetes.docx) |
| CI/CD для облака | [`Отчет_ДЗ8_CICD_Cloud.docx`](reports/Отчет_ДЗ8_CICD_Cloud.docx) |

Правила оформления — [Отчёты и шаблоны](reports/reports-and-templates.md).

---

## 🔗 Внешние ссылки

- [Ansible](https://docs.ansible.com/)
- [Docker Compose](https://docs.docker.com/compose/)
- [Kubernetes](https://kubernetes.io/docs/)
- [Prometheus](https://prometheus.io/docs/)
- [Grafana](https://grafana.com/docs/)
- [Loki](https://grafana.com/docs/loki/latest/)
- [GitHub Actions](https://docs.github.com/en/actions)
- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
