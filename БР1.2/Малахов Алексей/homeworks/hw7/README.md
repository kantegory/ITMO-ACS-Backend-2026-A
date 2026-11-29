# ДЗ7: технический дизайн облачной инфраструктуры

Приложение — сервис аренды недвижимости из ЛР3–ЛР6 (api-gateway + 6 сервисов,
PostgreSQL, RabbitMQ). Целевое облако — **Yandex Cloud**, регион `ru-central1`.
Скелет инфраструктуры — [`terraform/`](terraform/), проверен `terraform init -backend=false && terraform validate`.

## 1. Приложение

| Сервис | Порт | БД | Очередь | Вызывает синхронно |
|---|---|---|---|---|
| api-gateway | 8000 | — | — | все сервисы (прокси по префиксу) |
| auth-service | 3001 | `auth` | — | user-service |
| user-service | 3002 | `users` | — | review-service |
| property-service | 3003 | `properties` | publish `property_events`, consume `rental_events` | user, review |
| rental-service | 3004 | `rentals` | publish `rental_events` | user, property |
| messaging-service | 3005 | `messaging` | — | user-service |
| review-service | 3006 | `reviews` | consume `property_events` | rental, property, user |

```mermaid
flowchart LR
    gw[api-gateway] --> auth & user & prop & rent & msg & rev
    auth[auth-service] --> user[user-service]
    user --> rev[review-service]
    prop[property-service] --> user & rev
    rent[rental-service] --> user & prop
    msg[messaging-service] --> user
    rev --> rent & prop & user
    rent -.->|"rental.status_changed"| mq[[RabbitMQ]]
    mq -.->|"rental_events"| prop
    prop -.->|"property.status_changed"| mq
    mq -.->|"property_events"| rev
```

Все сервисы stateless: состояние только в PostgreSQL и RabbitMQ. Фото и аватары
хранятся ссылками (поле `url`), файлы приложение не принимает.

## 2. Архитектурные решения

| Решение | Почему |
|---|---|
| **Managed Service for Kubernetes** | 7 однотипных stateless-сервисов в контейнерах (ЛР3): нужны рестарты, healthcheck-и, rolling update, масштабирование. Control plane обслуживает облако. Compose на ВМ (ЛР4) — одна точка отказа. |
| **Managed Service for PostgreSQL**, один кластер, **отдельная база и пользователь на каждый сервис** | database-per-service из ДЗ4 на уровне баз и прав (сервис видит только свою БД), но без 6 отдельных кластеров — это в 6 раз дороже. Бэкапы, PITR и failover — у облака. Код уже берёт имя БД из `DB_NAME`. |
| **RabbitMQ в кластере (StatefulSet)** | Managed RabbitMQ в Yandex Cloud нет, есть только Kafka. Переписывать ДЗ5 под Kafka ради управляемости — неоправданно для двух очередей. |
| **Container Registry** | образы ближе к нодам, доступ по IAM (сервисный аккаунт нод — `images.puller`), сканер уязвимостей. |
| **ingress-nginx + Network Load Balancer со статическим IP** | один вход для всего API, TLS через cert-manager (Let's Encrypt). Статический IP — чтобы DNS не ломался при пересоздании балансировщика. ALB дороже и для одного домена не нужен. |
| **Object Storage** | бакет для будущих загрузок фото (presigned URL) и для Terraform state. |
| **Lockbox → Kubernetes Secret** | пароли БД, JWT-секрет, токен межсервисных вызовов не хранятся в git и манифестах. |
| **Terraform** | всё окружение создаётся и удаляется одной командой, тестовый и боевой контур совпадают. |
| **Мониторинг**: kube-prometheus-stack + Loki/Promtail в кластере | переносим дашборд и алерты из ЛР6, меняется только источник метрик (kube-state-metrics, kubelet). |

## 3. Облачные ресурсы

| Сущность приложения | Ресурс Yandex Cloud | Конфигурация (прод) |
|---|---|---|
| сеть | VPC `rental-vpc` | 3 подсети в зонах a, b, d |
| Kubernetes control plane | Managed Kubernetes, **региональный** мастер | 3 зоны, канал `STABLE` |
| ноды | группа нод (Compute Cloud) | 3 ноды × 2 vCPU / 4 ГБ / 64 ГБ SSD, по одной на зону, автомасштаб 3–6 |
| api-gateway, 6 сервисов | Deployment + Service (ClusterIP) | по 2 реплики, requests 100m / 128Mi, limits 500m / 256Mi |
| PostgreSQL | Managed PostgreSQL 16 | 2 хоста (a, b), s3-c2-m8, 20 ГБ network-ssd, бэкап 03:00, хранение 7 дней |
| RabbitMQ | StatefulSet `rabbitmq:3-management` | 3 реплики, quorum-очереди, PVC 10 ГБ network-ssd |
| вход | ingress-nginx + NLB | статический публичный IP |
| TLS | cert-manager + Let's Encrypt | ClusterIssuer HTTP-01 |
| DNS | Cloud DNS (публичная зона) | A-запись на статический IP |
| образы | Container Registry | `cr.yandex/<id>/rental-<service>:<sha>` |
| секреты | Lockbox | 4 секрета приложения |
| файлы | Object Storage | бакет `rental-media` (private), `rental-tfstate` |
| мониторинг | kube-prometheus-stack, Loki | в namespace `monitoring` |

## 4. Сеть

```mermaid
flowchart TB
    user([Пользователь]) -->|"HTTPS :443"| dns[Cloud DNS<br/>api.example.ru → static IP]
    dns --> nlb["Network Load Balancer<br/>статический IP"]

    subgraph vpc["VPC rental-vpc"]
        subgraph a["ru-central1-a · 10.10.0.0/24"]
            na[нода k8s]
            pga[(PostgreSQL master)]
        end
        subgraph b["ru-central1-b · 10.11.0.0/24"]
            nb[нода k8s]
            pgb[(PostgreSQL replica)]
        end
        subgraph d["ru-central1-d · 10.12.0.0/24"]
            nd[нода k8s]
        end
        master{{"k8s master<br/>(региональный)"}}
    end

    nlb -->|NodePort| na & nb & nd
    na & nb & nd -->|6432| pga
    pga -.->|репликация| pgb
    master --- na & nb & nd
    na & nb & nd -->|egress NAT| cr[(Container Registry)]
```

Путь запроса: пользователь → DNS → **NLB** (публичный статический IP) → NodePort
ingress-nginx на любой ноде → Service `api-gateway` (ClusterIP) → под gateway →
Service нужного сервиса → под сервиса → Managed PostgreSQL по приватному адресу
`c-<id>.rw.mdb.yandexcloud.net:6432`.

Адреса:

| Диапазон | Назначение |
|---|---|
| 10.10.0.0/24, 10.11.0.0/24, 10.12.0.0/24 | подсети нод и хостов БД |
| 10.96.0.0/16 | pod CIDR |
| 10.112.0.0/16 | service CIDR |

Публичный адрес есть только у NLB. Ноды получают публичные IP только ради
egress (скачивание образов с Docker Hub); в проде их заменяет NAT-шлюз.
БД и RabbitMQ доступны только внутри VPC / кластера.

Security groups:

| Группа | Входящие | Откуда |
|---|---|---|
| `sg-k8s-main` (мастер и ноды) | любой трафик | сама группа (ноды ↔ мастер, ноды ↔ ноды) |
| | любой трафик | pod CIDR и service CIDR |
| | TCP 0–65535 | `198.18.235.0/24`, `198.18.248.0/24` (healthcheck-и NLB) |
| | ICMP | подсети VPC |
| `sg-k8s-public` (ноды) | TCP 30000–32767 | 0.0.0.0/0 (NodePort для NLB) |
| `sg-k8s-api` (мастер) | TCP 443, 6443 | IP администратора / CI |
| `sg-postgres` | TCP 6432 | подсети нод + pod CIDR |

Исходящие — разрешены всем (образы, Let's Encrypt, apt).

## 5. Отказоустойчивость

- **Сервисы**: 2+ реплики, `topologySpreadConstraints` по `topology.kubernetes.io/zone`,
  PodDisruptionBudget `minAvailable: 1`, readiness/liveness-пробы на `/health`
  (проверяет и БД — ЛР6), HPA для gateway и property-service.
- **Ноды**: по одной в каждой зоне, автовосстановление и автомасштабирование группы.
- **Мастер**: региональный — 3 реплики control plane в разных зонах.
- **PostgreSQL**: master + реплика в другой зоне, автоматический failover, бэкап раз в сутки + WAL (PITR на любую секунду за 7 дней).
- **RabbitMQ**: 3 узла, quorum-очереди (Raft) переживают потерю одного узла; сообщения `durable`.
- **Graceful degradation**: обновление статуса объекта/отзывов идёт через очередь — если review-service лежит, события ждут в очереди, аренда продолжает работать.

| Сценарий | Что происходит | RTO | RPO |
|---|---|---|---|
| упал под | kubelet перезапускает, Service уводит трафик по readiness | секунды | 0 |
| упала нода | поды пересоздаются на других нодах, группа поднимает новую ВМ | 1–2 мин | 0 |
| отказ зоны | вторая реплика каждого сервиса в другой зоне; NLB исключает ноды зоны; failover PostgreSQL на реплику | 1–5 мин | ~0 (синхронная реплика) |
| упал хост PostgreSQL | failover на реплику, DNS `rw` указывает на нового мастера | ~1 мин | ~0 |
| удалили таблицу / ошибочная миграция | восстановление кластера на момент до ошибки (PITR) | 30–60 мин | секунды |
| сломанный релиз | `kubectl rollout undo` / деплой предыдущего тега | 1–2 мин | 0 |
| удалили namespace / кластер | `terraform apply` + повторный деплой из CI; данные в managed БД не затронуты | 20–30 мин | 0 |

Цели для приложения: **RTO 5 минут** для отказа инфраструктуры, **RPO не больше
минуты** — потерянное бронирование хуже, чем недоступность в течение нескольких минут.

## 6. План развёртывания

1. Бакет `rental-tfstate` (руками один раз) → backend Terraform.
2. `terraform apply`: сервисные аккаунты и роли → VPC, подсети, security groups →
   статический IP → Container Registry → Managed PostgreSQL (базы и пользователи) →
   кластер Kubernetes → группа нод.
3. `yc managed-kubernetes cluster get-credentials` → Helm: ingress-nginx
   (`loadBalancerIP` = статический IP), cert-manager, kube-prometheus-stack, Loki.
4. Образы из CI в Container Registry.
5. Манифесты приложения: namespace, Secret (из Lockbox), ConfigMap, RabbitMQ
   StatefulSet, Deployment + Service × 7, Ingress.
6. DNS A-запись → статический IP, проверка `https://<домен>/health`.

## 7. Стоимость и минимальная конфигурация для ЛР7

Прод-схема выше стоит порядка 15–20 тыс. ₽/мес (3 ноды, 2 хоста БД,
региональный мастер). Для ЛР7 разворачивается урезанная версия той же схемы —
тот же Terraform с другими переменными:

| Параметр | Прод | ЛР7 |
|---|---|---|
| мастер | региональный | зональный (`ru-central1-a`) |
| ноды | 3 × 2 vCPU / 4 ГБ, по зонам | 2 × 2 vCPU / 4 ГБ, прерываемые, одна зона |
| PostgreSQL | 2 хоста s3-c2-m8 | 1 хост b2.medium (burstable) |
| RabbitMQ | 3 реплики | 1 реплика |
| реплики сервисов | 2 | 1–2 |
| DNS | своя зона | sslip.io по статическому IP |

Что теряем: отказ зоны и прерывание нод приводят к простою, RPO для БД — до
последнего бэкапа/WAL. Ресурсы удаляются `terraform destroy` после сдачи.
