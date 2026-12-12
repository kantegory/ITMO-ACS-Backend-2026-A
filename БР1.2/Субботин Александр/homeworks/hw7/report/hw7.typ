#import "../../../.report/template.typ": *
#show: report.with(title: "ДЗ7: Технический дизайн облачной инфраструктуры для микросервисного веб-приложения (сервис аренды недвижимости)")

= Задача

Разработать технический дизайн облачной инфраструктуры (применяемые архитектурные решения,
облачные ресурсы, сетевая связность, отказоустойчивость) для микросервисного веб-приложения.

Проектируется размещение сервиса аренды недвижимости (вариант 4) из ЛР2–ЛР6 в Yandex Cloud.
Дизайн служит основой ЛР7 (развёртывание) и ДЗ8 (CI/CD); план развёртывания подкреплён
скелетом Terraform в `homeworks/hw7/terraform` (проходит `terraform validate`).

= Ход работы

== Описание приложения

Пять Go-микросервисов (Gin, gRPC + grpc-gateway) с подходом database-per-service и брокером
RabbitMQ. Внешний трафик принимает только api-gateway: REST-запросы к пользователям и чатам он
проксирует по HTTP, к объектам и бронированиям — переводит в gRPC.

#figure(
  table(
    columns: (auto, auto, auto, 1fr),
    align: left,
    table.header([*Сервис*], [*Протокол*], [*Хранилище*], [*Зависимости*]),
    [api-gateway], [HTTP :8080], [—], [user, chat (HTTP); property, booking (gRPC)],
    [user-service], [HTTP :8081], [user_db], [регистрация, вход, JWT],
    [property-service], [gRPC :9082], [property_db], [объекты, избранное; потребитель событий бронирований],
    [booking-service], [gRPC :9083], [booking_db], [property-service (gRPC), RabbitMQ (публикация событий)],
    [chat-service], [HTTP :8084], [chat_db], [сообщения по объектам],
    [RabbitMQ], [AMQP :5672], [очередь], [booking → property],
  ),
  caption: [Компоненты приложения],
)

#shot(image("../diagrams/app.png"), [Схема вызовов между компонентами])

Все сервисы stateless (состояние — в БД и брокере), конфигурируются переменными окружения,
имеют HTTP `/health`, а gRPC-сервисы — стандартный `grpc.health.v1` (ЛР6). Это делает их
пригодными для горизонтального масштабирования и замены pod'ов без потери данных.

== Модель размещения

#figure(
  table(
    columns: (auto, 1fr, 1fr),
    align: left,
    table.header([*Модель*], [*Плюсы*], [*Почему не выбрана / выбрана*]),
    [IaaS: ВМ + docker compose (как в ЛР4)], [просто, дёшево], [нет самовосстановления и балансировки между ВМ, масштабирование и обновления — вручную; одна ВМ — единая точка отказа],
    [FaaS / Serverless Containers], [оплата за запросы, scale-to-zero], [межсервисный gRPC и долгоживущий потребитель RabbitMQ плохо ложатся на модель «запрос — ответ»; холодные старты],
    [*CaaS: Managed Kubernetes*], [самовосстановление, rolling update и откат, HPA (ЛР8), декларативные манифесты, мастер обслуживает провайдер], [*выбрана* — основная линия курса; приложение уже контейнеризовано (ЛР3) и имеет healthcheck'и],
  ),
  caption: [Сравнение моделей размещения],
)

Провайдер — Yandex Cloud: управляемые Kubernetes, PostgreSQL, реестр, DNS, секреты и
объектное хранилище в одном облаке, оплата в рублях, ресурсы в трёх зонах региона ru-central1.

== Карта ресурсов

#figure(
  table(
    columns: (1fr, 1.2fr, 2.2fr),
    align: left,
    table.header([*Сущность приложения*], [*Облачный ресурс*], [*Конфигурация*]),
    [Go-сервисы (5 шт.)], [Deployment в Managed Kubernetes], [2–6 реплик (HPA), requests 100m CPU / 64 Mi, limits 500m / 128 Mi, probes, PDB `minAvailable: 1`, распределение по зонам (`topologySpreadConstraints`)],
    [Кластер], [Managed Service for Kubernetes], [региональный мастер (3 зоны), канал STABLE, Calico (NetworkPolicy), шифрование секретов в etcd ключом KMS],
    [Ноды], [группа нод кластера], [standard-v3, 2 vCPU / 4 ГБ, SSD 64 ГБ, автомасштабирование 3→6 нод, по одной на зону минимум, без публичных IP],
    [user/property/booking/chat_db], [Managed Service for PostgreSQL 16], [один кластер, 2 хоста (зоны a и b), s3-c2-m8, SSD 20 ГБ, отдельная БД и пользователь на сервис, пулер Odyssey (transaction), бэкапы 7 дней (PITR)],
    [RabbitMQ], [StatefulSet в кластере], [3 реплики, quorum-очереди, PVC network-ssd 10 ГБ (managed RabbitMQ в Yandex Cloud нет)],
    [Образы], [Container Registry], [репозиторий на сервис, политика очистки: 20 последних тегов],
    [Фото объектов, логи, tfstate], [Object Storage], [бакеты media (версионирование), loki (TTL 14 дней), состояние Terraform],
    [Секреты (JWT, пароли, DSN)], [Lockbox], [в кластер — External Secrets Operator, в git не хранятся],
    [Вход], [Network Load Balancer + ingress-nginx], [статический публичный IP, TLS — cert-manager + Let's Encrypt],
    [Домен], [Cloud DNS], [зона `rental.zzisst.space`, делегирована у регистратора NS-записями],
    [Мониторинг (ЛР6)], [kube-prometheus-stack, Loki, Grafana], [node-exporter → метрики нод, kube-state-metrics, логи всех pod'ов; ошибки — Sentry],
  ),
  caption: [Сущности приложения и облачные ресурсы],
)

Оценка ёмкости: 5 сервисов × 2 реплики × 100m = 1 vCPU запросов приложения, плюс
RabbitMQ (3 × 250m), ingress (2 × 100m) и мониторинг (~1.5 vCPU). Три ноды по 2 vCPU дают
6 vCPU — запас под HPA и выход одной зоны из строя (2 ноды × 2 vCPU = 4 vCPU всё ещё больше
суммарных запросов).

Соответствие локальной конфигурации (docker compose, ЛР4) и облачной:

#figure(
  table(
    columns: (1fr, 1fr),
    align: left,
    table.header([*docker compose (ЛР4)*], [*Kubernetes (ЛР7)*]),
    [`services:` + `image`, `environment`], [Deployment + ConfigMap/Secret],
    [сеть `rental_backend`, имя сервиса], [Service (ClusterIP), DNS `<svc>.<ns>.svc`],
    [`healthcheck`, `depends_on: service_healthy`], [readiness/liveness/startup probes],
    [`restart: unless-stopped`], [ReplicaSet поддерживает число реплик],
    [`mem_limit`], [`resources.requests/limits`],
    [nginx на хосте], [Ingress (ingress-nginx)],
    [postgres в контейнере], [Managed PostgreSQL],
  ),
  caption: [Перенос с docker compose на Kubernetes],
)

== Сетевая топология

#figure(
  table(
    columns: (auto, auto, 1fr),
    align: left,
    table.header([*Сеть*], [*CIDR*], [*Назначение*]),
    [VPC `rental-prod-net`], [10.10.0.0/16], [вся инфраструктура],
    [подсеть ru-central1-a], [10.10.1.0/24], [ноды, мастер, PostgreSQL (master)],
    [подсеть ru-central1-b], [10.10.2.0/24], [ноды, мастер, PostgreSQL (реплика)],
    [подсеть ru-central1-d], [10.10.3.0/24], [ноды, мастер],
    [pod CIDR], [10.112.0.0/16], [адреса pod'ов (Calico)],
    [service CIDR], [10.96.0.0/16], [ClusterIP сервисов],
  ),
  caption: [Адресный план],
)

#shot(image("../diagrams/network.png"), [Сетевая топология: VPC, подсети по зонам, путь трафика])

Ноды и БД не имеют публичных адресов: исходящий трафик (скачивание образов, Sentry, SMTP)
идёт через NAT-шлюз, входящий — только через балансировщик. Путь запроса пользователя:

+ DNS `rental.zzisst.space` → статический IP Network Load Balancer;
+ NLB → NodePort ingress-nginx на любой здоровой ноде (проверки здоровья балансировщика);
+ ingress-nginx завершает TLS и маршрутизирует: `/` → Service `api-gateway`, `/grafana/` → Grafana;
+ api-gateway → Service'ы `user-service`, `chat-service` (HTTP) и `property-service`, `booking-service` (gRPC) по внутреннему DNS кластера;
+ сервисы → Managed PostgreSQL (порт 6432, пулер) по приватной сети и RabbitMQ (ClusterIP).

#figure(
  table(
    columns: (auto, 1fr),
    align: left,
    table.header([*Security group*], [*Правила*]),
    [`k8s-main`], [проверки здоровья NLB; весь трафик внутри группы (мастер ↔ ноды); pod/service CIDR; ICMP внутри VPC; исходящий — любой],
    [`k8s-public`], [входящий TCP 30000–32767 (NodePort ingress) из интернета],
    [`k8s-api`], [TCP 443 к API Kubernetes — в проде только с адресов CI и администратора],
    [`db`], [TCP 6432 только из подсетей нод],
  ),
  caption: [Группы безопасности],
)

Внутри кластера дополнительно действуют NetworkPolicy (Calico): к pod'ам сервисов разрешён
доступ только от api-gateway и Prometheus, к RabbitMQ — только от booking- и property-service.

== Отказоустойчивость

Основные механизмы: несколько реплик каждого сервиса, распределённых по зонам
(`topologySpreadConstraints` по `topology.kubernetes.io/zone`), `PodDisruptionBudget`,
probes, региональный мастер, группа нод в трёх зонах с автомасштабированием, кластер
PostgreSQL из двух хостов в разных зонах с автоматическим переключением, quorum-очереди
RabbitMQ на трёх репликах, ежедневные бэкапы БД и версионирование бакета.

#figure(
  table(
    columns: (auto, 1fr, auto, auto),
    align: left,
    table.header([*Сценарий*], [*Что происходит*], [*RTO*], [*RPO*]),
    [падение pod'а], [liveness-probe / контроллер перезапускает; трафик уходит на другие реплики (readiness)], [секунды], [0],
    [отказ ноды], [pod'ы пересоздаются на других нодах, Cluster Autoscaler добавляет ноду; PDB не даёт снять последнюю реплику при обслуживании], [1–5 мин], [0],
    [отказ зоны], [реплики в двух других зонах обслуживают трафик, мастер региональный; PostgreSQL переключается на хост в другой зоне], [до 5 мин], [секунды (синхронная реплика)],
    [отказ мастера PostgreSQL], [автоматический failover на реплику, пулер переподключает клиентов], [1–2 мин], [≈0],
    [удалены данные / таблица], [восстановление из бэкапа на момент времени (PITR) в новый кластер, переключение строки подключения], [~1 ч], [до минут (WAL)],
    [неудачный релиз], [`readiness` не пускает трафик на новые pod'ы, rolling update останавливается; `kubectl rollout undo` / откат в CI], [минуты], [0],
    [потеря pod'а RabbitMQ], [quorum-очередь продолжает работу на 2 из 3 реплик], [0], [0],
    [недоступен реестр], [уже запущенные pod'ы работают; новые используют кэш образов на нодах], [—], [—],
    [потеря региона], [вне рамок дизайна: восстановление из бэкапов БД и манифестов в git в другом регионе], [часы], [до 24 ч],
  ),
  caption: [Сценарии отказов],
)

Целевая доступность сервиса — 99.9% в месяц (≈43 мин простоя): она ограничена SLA
управляемых сервисов и самым слабым звеном — одиночным регионом.

== План развёртывания

Порядок создания ресурсов (зависимости Terraform выводит сам по ссылкам между ресурсами):

+ сеть: VPC, NAT-шлюз, таблица маршрутов, подсети в трёх зонах, статический IP, security groups;
+ IAM: сервисные аккаунты кластера, нод и CI с минимальными ролями, ключ KMS;
+ Container Registry и репозитории с политиками очистки;
+ Managed PostgreSQL: кластер, пользователи и БД сервисов;
+ Kubernetes: кластер и группа нод;
+ Object Storage, Lockbox, Cloud DNS (зона и A-запись на IP балансировщика);
+ в кластере (Helm): ingress-nginx (Service LoadBalancer с выданным IP), cert-manager,
  External Secrets Operator, kube-prometheus-stack и Loki;
+ приложение: `kubectl apply -k` манифестов (ЛР7), далее — CI/CD (ДЗ8).

Скелет Terraform (`homeworks/hw7/terraform`):

```
versions.tf      провайдер yandex-cloud/yandex ~> 0.262, бэкенд S3 (Object Storage)
variables.tf     облако, каталог, зоны, размеры нод, пароли БД (sensitive)
network.tf       VPC, NAT, маршруты, подсети по зонам, статический IP, 4 security group
iam.tf           сервисные аккаунты, роли по принципу наименьших привилегий, ключ KMS
registry.tf      Container Registry, репозитории сервисов, политики очистки
postgres.tf      Managed PostgreSQL 16: 2 хоста, БД и пользователь на сервис
k8s.tf           региональный кластер + группа нод с автомасштабированием 3→6
storage-dns.tf   бакеты media/loki, Cloud DNS, Lockbox
outputs.tf       ID кластера, адрес реестра, IP ingress, FQDN хостов БД
```

```nginx
resource "yandex_kubernetes_cluster" "main" {
  name       = "${var.env}-k8s"
  network_id = yandex_vpc_network.main.id
  master {
    version = var.k8s_version
    regional {
      region = "ru-central1"
      dynamic "location" {
        for_each = var.zones
        content {
          zone      = location.value
          subnet_id = yandex_vpc_subnet.private[location.value].id
        }
      }
    }
  }
  service_account_id      = yandex_iam_service_account.k8s_cluster.id
  node_service_account_id = yandex_iam_service_account.k8s_nodes.id
  network_policy_provider = "CALICO"
  kms_provider { key_id = yandex_kms_symmetric_key.k8s.id }
}
```

Проверка конфигурации:

```
$ terraform init -backend=false
- Installed yandex-cloud/yandex v0.264.0 (self-signed, key ID E40F590B50BB8E40)
$ terraform fmt -check -recursive && terraform validate
Success! The configuration is valid.
```

Применение: `terraform init -backend-config=backend.hcl`, затем `terraform plan` и
`terraform apply` с `TF_VAR_pg_passwords` из хранилища секретов.

== Бюджет и связь с ЛР7

Основные статьи расходов — региональный мастер Kubernetes, три постоянно работающие ноды,
кластер PostgreSQL из двух хостов и балансировщик; в сумме это порядка десятков тысяч
рублей в месяц, что выходит за рамки учебного бюджета. Поэтому в ЛР7 те же манифесты
разворачиваются в локальном кластере Kubernetes (kind, 3 ноды с метками зон), а отличия
от дизайна (PostgreSQL в кластере вместо managed, NodePort вместо NLB, self-signed TLS)
фиксируются в отчёте ЛР7. Terraform-конфигурация остаётся готовой к применению в облаке.

= Вывод

Спроектировано размещение микросервисного приложения в Yandex Cloud на Managed Kubernetes:
выбрана модель CaaS и обоснован отказ от ВМ и serverless; составлена карта ресурсов
(кластер с региональным мастером и нодами в трёх зонах, Managed PostgreSQL с репликой,
RabbitMQ в кластере, реестр, Object Storage, Lockbox, DNS); описана сетевая топология с
адресным планом, группами безопасности и путём трафика; разобраны сценарии отказов с RTO/RPO.
План развёртывания реализован скелетом Terraform, который проходит `terraform validate`
и служит основой для ЛР7 и ДЗ8.
