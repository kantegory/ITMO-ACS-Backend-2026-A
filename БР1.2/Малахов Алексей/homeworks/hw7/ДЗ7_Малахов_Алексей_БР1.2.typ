#set page(
  paper: "a4",
  margin: (top: 2cm, bottom: 2cm, left: 3cm, right: 1.5cm),
)

#set text(
  font: ("Times New Roman", "Liberation Serif"),
  size: 14pt,
  lang: "ru",
)

#set par(justify: true)

#show heading: it => {
  set text(size: 14pt)
  it
  v(0.5cm)
}

#show raw.where(block: true): set text(size: 10pt)

#align(center)[
  #text(weight: "bold")[
    САНКТ-ПЕТЕРБУРГСКИЙ НАЦИОНАЛЬНЫЙ\
    ИССЛЕДОВАТЕЛЬСКИЙ УНИВЕРСИТЕТ ИТМО
  ]
]

#v(4cm)

#align(center)[
  #text(size: 18pt)[*Дисциплина:* Бэк-энд разработка]
  #v(0.5cm)
  #text(size: 18pt)[Отчет]
  #v(0.5cm)
  #text(size: 18pt)[Домашняя работа №7]
]

#v(3cm)

#align(right)[
  Выполнил:
  #v(0.3cm)
  Малахов Алексей Витальевич
  #v(0.3cm)
  Группа К3439
  #v(0.8cm)
  Проверил:\
  Добряков Д. И.
]

#v(1fr)

#align(center)[
  Санкт-Петербург

  2026 г.
]

#pagebreak()

= Задача

Разработать технический дизайн облачной инфраструктуры для микросервисного приложения: архитектурные решения, облачные ресурсы, сетевая связность, отказоустойчивость.

= Ход работы

== Приложение

Сервис аренды недвижимости из ЛР3–ЛР6: api-gateway и 6 сервисов на Express + TypeORM, PostgreSQL, RabbitMQ. Сервисы stateless, состояние только в БД и очереди. Через RabbitMQ идут события смены статуса аренды и объекта.

#figure(
  image("img/services.png", width: 100%),
  caption: [Взаимодействие сервисов],
)

#set text(size: 11pt)
#table(
  columns: (auto, auto, auto, 1fr),
  table.header([*Сервис*], [*Порт*], [*БД*], [*Очередь*]),
  [api-gateway], [8000], [—], [—],
  [auth-service], [3001], [`auth`], [—],
  [user-service], [3002], [`users`], [—],
  [property-service], [3003], [`properties`], [publish `property_events`, consume `rental_events`],
  [rental-service], [3004], [`rentals`], [publish `rental_events`],
  [messaging-service], [3005], [`messaging`], [—],
  [review-service], [3006], [`reviews`], [consume `property_events`],
)
#set text(size: 14pt)

== Архитектурные решения

Облако — Yandex Cloud, регион `ru-central1`.

- *Managed Kubernetes.* 7 однотипных контейнерных stateless-сервисов: нужны рестарты, пробы, rolling update, масштабирование. Control plane обслуживает облако. Compose на одной ВМ (ЛР4) — единая точка отказа.
- *Managed PostgreSQL, один кластер, отдельная база и пользователь на каждый сервис.* Это database-per-service из ДЗ4 на уровне баз и прав, но без шести отдельных кластеров, которые в шесть раз дороже. Бэкапы, PITR и failover — у облака. Код уже читает имя базы из `DB_NAME`, переделывать не нужно.
- *RabbitMQ в кластере (StatefulSet).* Managed RabbitMQ в Yandex Cloud нет, только Kafka. Переписывать две очереди из ДЗ5 под Kafka не оправдано.
- *Container Registry* — образы рядом с нодами, доступ по IAM.
- *ingress-nginx + Network Load Balancer со статическим IP* — один вход, TLS через cert-manager. Статический IP, чтобы DNS не ломался при пересоздании балансировщика.
- *Lockbox* — пароли и токены не лежат в git и манифестах.
- *Object Storage* — бакет под загрузку фото (сейчас приложение хранит только ссылки) и Terraform state.
- *Мониторинг* — kube-prometheus-stack и Loki в кластере, переносится дашборд и алерты из ЛР6.
- *Terraform* — всё окружение создаётся и удаляется одной командой.

== Облачные ресурсы

#set text(size: 11pt)
#table(
  columns: (auto, auto, 1fr),
  table.header([*Сущность*], [*Ресурс*], [*Конфигурация*]),
  [сеть], [VPC], [3 подсети в зонах a, b, d],
  [control plane], [Managed Kubernetes], [региональный мастер, 3 зоны],
  [ноды], [группа нод], [3 × 2 vCPU / 4 ГБ / 64 ГБ SSD, по одной на зону, автомасштаб 3–6],
  [7 сервисов], [Deployment + Service], [по 2 реплики, requests 100m/128Mi, limits 500m/256Mi],
  [PostgreSQL], [Managed PostgreSQL 16], [2 хоста (a, b), s3-c2-m8, 20 ГБ SSD, бэкап 7 дней],
  [RabbitMQ], [StatefulSet], [3 реплики, quorum-очереди, PVC 10 ГБ],
  [вход], [ingress-nginx + NLB], [статический публичный IP],
  [TLS, DNS], [cert-manager, Cloud DNS], [Let's Encrypt, A-запись на IP],
  [образы], [Container Registry], [`cr.yandex/<id>/rental-<service>:<sha>`],
  [секреты], [Lockbox], [пароли БД, JWT-секрет, сервисный токен],
  [файлы], [Object Storage], [бакет `rental-media`],
)
#set text(size: 14pt)

== Сеть

#figure(
  image("img/network.png", width: 90%),
  caption: [Сетевая топология],
)

Путь запроса: пользователь → DNS → NLB (публичный статический IP) → NodePort ingress-nginx → Service `api-gateway` → под gateway → Service нужного сервиса → под → Managed PostgreSQL по приватному адресу `c-<id>.rw.mdb.yandexcloud.net:6432`.

Подсети нод и БД: `10.10.0.0/24`, `10.11.0.0/24`, `10.12.0.0/24`; поды — `10.96.0.0/16`, сервисы — `10.112.0.0/16` (не пересекаются с VPC). Публичный адрес только у балансировщика, БД и RabbitMQ доступны только изнутри.

#set text(size: 11pt)
#table(
  columns: (auto, 1fr, 1fr),
  table.header([*Группа*], [*Входящие*], [*Откуда*]),
  [`sg-k8s-main`], [любой трафик], [сама группа, CIDR подов и сервисов],
  [], [TCP 0–65535], [healthcheck-и NLB (`198.18.235.0/24`, `198.18.248.0/24`)],
  [`sg-k8s-public`], [TCP 30000–32767], [0.0.0.0/0 (NodePort для NLB)],
  [`sg-k8s-api`], [TCP 443, 6443], [IP администратора и CI],
  [`sg-postgres`], [TCP 6432], [подсети нод и CIDR подов],
)
#set text(size: 14pt)

== Отказоустойчивость

- сервисы: 2+ реплики, разнесены по зонам (`topologySpreadConstraints`), PodDisruptionBudget `minAvailable: 1`, readiness/liveness на `/health` с проверкой БД (ЛР6);
- ноды по одной в каждой зоне, автовосстановление группы;
- мастер региональный — 3 реплики в разных зонах;
- PostgreSQL: мастер и реплика в разных зонах, автоматический failover, ежедневный бэкап + WAL (восстановление на любую секунду за 7 дней);
- RabbitMQ: 3 узла, quorum-очереди переживают потерю узла;
- смена статусов идёт через очередь: если review-service лежит, события ждут, аренда работает.

#set text(size: 11pt)
#table(
  columns: (auto, 1fr, auto, auto),
  table.header([*Сценарий*], [*Что происходит*], [*RTO*], [*RPO*]),
  [упал под], [перезапуск, трафик уходит по readiness], [секунды], [0],
  [упала нода], [поды переезжают, группа создаёт новую ВМ], [1–2 мин], [0],
  [отказ зоны], [реплики в других зонах, failover БД на реплику], [1–5 мин], [≈0],
  [удалили таблицу], [восстановление кластера БД на момент до ошибки (PITR)], [30–60 мин], [секунды],
  [сломанный релиз], [`kubectl rollout undo`], [1–2 мин], [0],
  [удалили кластер], [`terraform apply` + деплой из CI, данные в managed БД целы], [20–30 мин], [0],
)
#set text(size: 14pt)

Цель для приложения: RTO 5 минут при отказе инфраструктуры, RPO не больше минуты — потерянное бронирование хуже нескольких минут недоступности.

== План развёртывания

1. Бакет для Terraform state (один раз вручную).
2. `terraform apply`: сервисные аккаунты → VPC, подсети, security groups → статический IP → Container Registry → PostgreSQL (базы и пользователи) → кластер → группа нод.
3. Helm: ingress-nginx (`loadBalancerIP` = статический IP), cert-manager, kube-prometheus-stack, Loki.
4. Образы из CI в Container Registry.
5. Манифесты: namespace, Secret, ConfigMap, RabbitMQ, Deployment + Service × 7, Ingress.
6. DNS → статический IP, проверка `/health`.

Скелет Terraform — в `homeworks/hw7/terraform/`, проверен `terraform validate` (Terraform 1.17, провайдер yandex 0.255). Мастер собирается из блоков `master_location`: одна зона даёт зональный мастер, три — региональный:

```hcl
resource "yandex_kubernetes_cluster" "rental" {
  network_id         = yandex_vpc_network.rental.id
  cluster_ipv4_range = var.pod_cidr
  service_ipv4_range = var.service_cidr
  master {
    dynamic "master_location" {
      for_each = local.zones   # 3 зоны или 1 для ЛР7
      content {
        zone      = master_location.value
        subnet_id = yandex_vpc_subnet.zone[master_location.value].id
      }
    }
    security_group_ids = [yandex_vpc_security_group.k8s_main.id,
                          yandex_vpc_security_group.k8s_api.id]
  }
  service_account_id      = yandex_iam_service_account.k8s.id
  node_service_account_id = yandex_iam_service_account.nodes.id
  release_channel         = "STABLE"
}

resource "yandex_mdb_postgresql_database" "svc" {
  for_each   = local.services   # auth, users, properties, ...
  cluster_id = yandex_mdb_postgresql_cluster.rental.id
  name       = each.key
  owner      = yandex_mdb_postgresql_user.svc[each.key].name
}
```

== Минимальная конфигурация для ЛР7

Прод-схема стоит порядка 15–20 тыс. ₽ в месяц. Для ЛР7 разворачивается та же схема с переменной `ha = false`:

#set text(size: 11pt)
#table(
  columns: (auto, 1fr, 1fr),
  table.header([*Параметр*], [*Прод*], [*ЛР7*]),
  [мастер], [региональный], [зональный],
  [ноды], [3, по зонам], [2 прерываемые, одна зона],
  [PostgreSQL], [2 хоста s3-c2-m8], [1 хост b2.medium],
  [RabbitMQ], [3 реплики], [1 реплика],
  [DNS], [своя зона], [sslip.io по статическому IP],
)
#set text(size: 14pt)

В урезанной версии отказ зоны или прерывание нод дают простой, данные БД восстанавливаются из бэкапа. После сдачи ресурсы удаляются `terraform destroy`.

= Вывод

Спроектирована инфраструктура в Yandex Cloud: Managed Kubernetes в трёх зонах, Managed PostgreSQL с отдельной базой на сервис и репликой в другой зоне, RabbitMQ в кластере, вход через NLB со статическим IP и ingress-nginx. Описаны сеть с security groups, сценарии отказов с RTO/RPO и план развёртывания со скелетом Terraform, который одной переменной переключается в минимальную конфигурацию для ЛР7.
