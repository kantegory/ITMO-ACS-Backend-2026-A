# Развёртывание, CI/CD и мониторинг

## Локальный запуск (Docker Compose)

Весь стек приложения (4 экземпляра PostgreSQL 15, ZooKeeper, Kafka и 6 Go-микросервисов) описан в файле `БР1.1/Gordeev_Artem/labs/lab2/docker-compose.yml`.

```bash
cd БР1.1/Gordeev_Artem/labs/lab2
docker compose up -d --build
```

После запуска API Gateway доступен по адресу `http://localhost:8080`, а проверка состояния — по `GET http://localhost:8080/health`.

| Компонент | Порт на хосте | Назначение |
| :--- | :--- | :--- |
| `api-gateway` | `8080` | Точка входа API (`/v1/*`, `/health`) |
| `auth-service` | `8081` | Сервис аутентификации |
| `profile-service` | `8082` | Профили и компании |
| `resume-service` | `8083` | Резюме |
| `job-service` | `8084` | Вакансии и отклики |
| `auth-db` .. `job-db` | `15432`–`15435` | PostgreSQL 15 для каждого сервиса |
| `kafka` / `zookeeper` | `9092` / `2181` | Брокер событий |

Остановка и удаление контейнеров (с сохранением или очисткой томов БД):

```bash
docker compose down        # остановить контейнеры
docker compose down -v     # остановить и удалить volume с данными
```

## Облачное развёртывание (HomeLab k3s + ArgoCD)

В продакшене приложение развёрнуто в частном облаке (Proxmox VE 9.3, сеть `10.173.1.0/24`), подготовленном через **OpenTofu** и **Ansible** в репозитории `HomeLab-IaC`:

- **VPS (`10.10.8.1`)**: публичный вход, обратный прокси Zoraxy (`80/443/tcp`), туннель AmneziaWG, защита `nftables` + CrowdSec.
- **ВМ `docker-01` (`10.173.1.10`)**: выделенные данные (`postgres:15-alpine`, `pgbouncer`, `apache/kafka:4.4.0`) и стек мониторинга.
- **ВМ `k3s-01` (`10.173.1.20`)**: одноузловой кластер **k3s**, Ingress-контроллер **Traefik**, **ArgoCD**, **Grafana Alloy** и **Stakater Reloader**.

Приложения описаны Helm-чартом `bjw-s-labs/app-template` (`v5.4.0`) в `argocd/apps/unhappyjob/` (базовая конфигурация `base/values.yaml` + оверлей `overlays/prod/values-prod.yaml`):

- `api-gateway` работает в 2 репликах (`replicas: 2`, `PodDisruptionBudget: minAvailable: 1`) за Traefik Ingress для домена `unhappyjob.gortem.ru`.
- Для каждого HTTP-сервиса настроены `readiness` и `liveness` пробы на `/health` и лимиты ресурсов (`250m` CPU / `128Mi` RAM для API-сервисов; `150m` CPU / `128Mi` RAM для `notification-service`).
- Секреты БД и `JWT_SECRET` зашифрованы через **SOPS + age** (`secret.enc.yaml` + KSOPS `secret-generator.yaml`).

## GitOps CI/CD пайплайн

Пайплайн `.github/workflows/deploy.yml` автоматизирует доставку изменений кода из `БР1.1/Gordeev_Artem/labs/lab2/**`:

```mermaid
flowchart LR
    Push["Push в ветку / main"] --> Detect["detect-changes<br/>(определение изменённых сервисов)"]
    Detect --> Vet["vet<br/>(go vet ./...)"]
    Vet --> Build["build-and-push<br/>(Docker Buildx -> ghcr.io/jubastik/acs-*)"]
    Build --> GitOps["update-gitops<br/>(yq обновление тега sha-<7> + helm template)"]
    GitOps --> Argo["ArgoCD auto-sync<br/>(k3s-01 rolling update)"]
```

1. **detect-changes** — по `git diff` определяет, какие из 6 сервисов изменились.
2. **vet** — запускает `go vet ./...` для изменённых сервисов.
3. **build-and-push** — собирает образы `linux/amd64` и публикует в GHCR с тегами `latest` и `sha-<7 символов>`.
4. **update-gitops** — обновляет тег образа в `HomeLab-IaC/argocd/apps/unhappyjob/overlays/prod/values-prod.yaml`, валидирует рендер через `helm template` и пушит коммит, который подхватывает ArgoCD.

## Мониторинг и алертинг (Grafana + Prometheus + Loki)

Наблюдаемость реализована связкой стека на `docker-01` и агента **Grafana Alloy** (DaemonSet) на `k3s-01`:

| Инструмент | Источник данных / Назначение |
| :--- | :--- |
| **Grafana Alloy** (`k3s-01`) | Собирает метрики хоста (unix exporter), контейнеров (`cAdvisor`), логи всех подов (`loki.source.kubernetes`) и выполняет HTTP-пробы (`blackbox`) `/health` всех 6 сервисов каждые 15 с |
| **Prometheus** (`docker-01:9090`) | Принимает метрики по `remote_write` от Alloy, скрейпит `node-exporter` (`:9100`) и `postgres-exporter` (`:9187`), хранение 15 дней / 4 ГБ |
| **Loki** (`docker-01:3100`) | Централизованное хранилище логов контейнеров k3s с метками `namespace`, `pod`, `container`, `app` |
| **Alertmanager** (`docker-01:9093`) | Правила `ServiceDown` (проба `/health` не отвечает > 1 мин) и `PostgresDown` (`pg_up == 0` > 1 мин) с отправкой уведомлений в Telegram |
| **Grafana** (`docker-01:3000`) | Единый дашборд: CPU/RAM/Disk/Network узлов, статус healthcheck сервисов, логи подов и метрики PostgreSQL |
