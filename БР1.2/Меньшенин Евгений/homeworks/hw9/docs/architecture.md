# Облачная архитектура

Учебный контур: Yandex Compute Cloud, Ubuntu 24.04, 8 vCPU, 32 GiB RAM, 100 GiB SSD, одна подсеть 10.40.0.0/24 и одна ВМ с K3s. Ресурсы описаны Terraform в ДЗ7; ОС и K3s настраивает Ansible в ЛР5. Это плановый контур полного стека. Для предоставленного сервера 2.56.123.58 (Ubuntu 26.04, 1 vCPU, 2 GB RAM) подготовлен отдельный small-vm профиль полного набора компонентов. Он сохраняет шесть сервисов, пять PostgreSQL, Kafka и семь компонентов monitoring, но уменьшает ресурсы, объёмы PVC и retention. API использует NodePort 30080; существующий Caddy на 80/443 не перенастраивается. Traefik и ServiceLB отключены. На одной малой ВМ этот контур не обеспечивает отказоустойчивость или запас производительности. Terraform описывает расширенный вариант и не создаёт дополнительные платные ресурсы при доставке на существующий сервер.

Small-vm использует одну реплику каждого сервиса и HPA только для gateway: 1–2 реплики, CPU 80% от request 50m. На pod приложения задано request 50m/96Mi, limit 500m/224Mi, heap 96 MiB. RollingUpdate с maxSurge=0 и maxUnavailable=1 ограничивает пиковое число подов, допуская простой сервиса при обновлении. Пять БД имеют отдельные PVC 1 GiB, Kafka — 2 GiB; monitoring хранит метрики и логи в пределах суток. Для памяти используется 3 GiB disk swap с LimitedSwap и zswap. Исходные SLO сохраняются как цели, а не гарантии этой конфигурации.

```text
Клиент --HTTPS:443--> Traefik --> API Gateway:8080
                                 |-- identity:8081 ---- auth-db:5432
                                 |-- restaurant:8082 -- restaurant-db:5432
                                 |-- availability:8083 availability-db:5432
                                 |-- booking:8084 ----- booking-db:5432
                                 |-- feedback:8085 ---- feedback-db:5432
                                Kafka:9092, restaurant.events
Prometheus <-- /metrics, /health, cAdvisor, node-exporter, kube-state-metrics
Grafana --> Prometheus + Loki <-- Alloy <-- Kubernetes pod logs
```

| Компонент | Данные и связность | Масштабирование |
| --- | --- | --- |
| Gateway | JWT, маршрутизация к пяти сервисам | HPA 2–6 подов |
| Identity | Пользователи, JWT; auth_db | HPA 2–6 |
| Restaurant | Рестораны, меню; restaurant_db | HPA 2–6 |
| Availability | Столики, резервы; availability_db | HPA 2–6 |
| Booking | Бронирования; booking_db; HTTP к identity, restaurant, availability | HPA 2–6 |
| Feedback | Отзывы; feedback_db; HTTP к identity, restaurant | HPA 2–6 |
| PostgreSQL | Пять StatefulSet, отдельный PVC 5 GiB на БД | Одна реплика на БД |
| Kafka | KRaft, restaurant.events, PVC 10 GiB | Один брокер |

Сервисы обнаруживают друг друга по Kubernetes DNS. PostgreSQL и Kafka не публикуются наружу. NetworkPolicy разрешает внутреннюю связность и сбор метрик из monitoring. SSH и API Kubernetes доступны только из admin_cidr. TLS-сертификат и DNS-имя создаются перед включением Ingress.

Secrets содержат JWT_SECRET, SERVICE_TOKEN и пять независимых паролей БД; K3s шифрует Secrets на диске. Приложения работают без root и без service account token. GHCR хранит образы с полным SHA коммита. Для приватных образов нужен imagePullSecret.

Две реплики и PDB защищают от потери отдельного пода и позволяют rolling update. Отказ ВМ, диска или single-broker Kafka вызывает простой. Local-path PVC привязаны к ВМ; HPA увеличивает число подов, но не вычислительные ресурсы самой ВМ. Заявлять межзонную отказоустойчивость этого контура нельзя.

Переход к production: managed Kubernetes с узлами в нескольких зонах, сетевые CSI-диски, PostgreSQL с репликами и PITR, Kafka из трёх брокеров с replication factor 3 и min.insync.replicas 2, отдельное хранилище резервных копий. Сначала проверить конкуренцию резервирования и идемпотентность событий под нагрузкой: увеличение числа реплик само по себе не доказывает корректность конкурентных бронирований.

Плановые SLO: 99.5% доступности в месяц, p95 < 500 ms, p99 < 1000 ms, доля ошибок < 1% на целевом профиле. Это целевые значения, подтверждаемые испытаниями. Для учебного контура целевые RPO 24 часа и RTO 2 часа требуют ежедневных внешних резервных копий и проверенного восстановления.

Стоимость определяется VM, SSD, публичным IP и трафиком. Перед terraform apply проверить план и калькулятор своего облака; в текущей работе платные ресурсы не создавались.

Источники: [K3s configuration](https://docs.k3s.io/installation/configuration), [Yandex Terraform](https://yandex.cloud/en/docs/tutorials/infrastructure-management/terraform-quickstart), [Kubernetes HPA](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/).
