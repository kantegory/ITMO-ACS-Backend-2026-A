# ДЗ7. Технический дизайн облачной инфраструктуры сервиса бронирования

Для сервиса бронирования выбран Yandex Managed Service for Kubernetes. Кластер размещается в трёх зонах, чтобы при отказе одной зоны приложение могло продолжить работу на оставшихся узлах. Это проект нового контура. Облачные ресурсы пока не созданы.

## Архитектура

```mermaid
flowchart LR
    client["Клиент"] -->|"HTTPS 443"| alb["Application Load Balancer"]
    admin["Администратор"] -->|"HTTPS 443 через VPN"| nlb["Внутренний Network Load Balancer"]
    subgraph cluster["Managed Kubernetes: зоны a, b и d"]
        gateway["API Gateway"] --> services["Identity, Restaurant, Availability, Booking, Feedback"]
        gateway & services -.->|"Метрики /metrics"| prometheus["Prometheus"]
        prometheus -.->|"Данные для дашбордов"| grafana["Grafana"]
    end
    alb -->|"HTTP 8080"| gateway
    nlb -->|"HTTPS 3000"| grafana
    services -->|"TLS 6432"| db["Managed PostgreSQL: 5 БД, 3 хоста"]
    services <-->|"SASL_SSL 9091"| kafka["Managed Kafka: 3 брокера"]
```

Мастер и рабочие узлы Kubernetes размещаются в зонах `ru-central1-a`, `ru-central1-b` и `ru-central1-d`. Yandex Cloud обслуживает управляющую плоскость. Настройки приложения, права доступа и резервные копии остаются в зоне ответственности команды. [Рекомендации Yandex Cloud](https://yandex.cloud/en/docs/managed-kubernetes/concepts/usage-recommendations).

## Ресурсы

| Компонент | Конфигурация |
| --- | --- |
| Рабочие узлы | Одна группа по 1–3 узла в каждой зоне. На узел — 4 vCPU, 8 ГиБ RAM и SSD 50 ГиБ. Стартуем с трёх узлов. |
| API Gateway | HPA от 3 до 6 реплик при целевой загрузке CPU 65% от запроса. |
| Внутренние сервисы | По две реплики каждого сервиса. |
| Pod приложения | Запрос 250m CPU и 384 МиБ RAM, лимит 1 vCPU и 768 МиБ. Одинаково для Gateway и внутренних сервисов. |
| PostgreSQL | Три хоста `s3-c2-m8`, по одному в каждой зоне, с SSD 30 ГБ на хост. У каждого сервиса своя БД и роль. |
| Kafka | Три брокера `s3-c2-m8` в режиме KRaft, по одному в каждой зоне. SSD 30 ГБ на брокер. Для `restaurant.events` — три реплики, `min.insync.replicas=2`, `acks=all` и хранение 7 суток. |

При штатной работе 13 pod приложения запрашивают 3,25 vCPU и 4,875 ГиБ RAM. На максимуме HPA 16 pod запрашивают 4 vCPU и 6 ГиБ. После потери одной зоны у двух стартовых узлов остаётся 8 vCPU и 16 ГиБ до вычета системного резерва. Из этого запаса также выделяются ресурсы на мониторинг и временные реплики при обновлении. [Параметры Helm](../../labs/lab7/chart/values.yaml).

Реплики одного сервиса распределяются по зонам с помощью topology spread constraints. HPA добавляет pod Gateway при росте загрузки CPU. Cluster Autoscaler добавляет узел, когда pod не помещается на существующие. При плановом обслуживании PDB сохраняет минимум две доступные реплики Gateway и одну реплику каждого внутреннего сервиса. [Автомасштабирование](https://yandex.cloud/en/docs/managed-kubernetes/concepts/autoscale) · [Распределение реплик](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/) · [PDB](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/).

## Сеть и доступ

В каждой зоне у ALB и рабочих узлов свои подсети в общей VPC. У рабочих узлов только приватные адреса. Gwin настраивает маршруты от ALB до pod через подсети балансировщика. [Маршрутизация до pod](https://yandex.cloud/en/docs/application-load-balancer/tools/gwin/routes-pod).

- Клиент обращается по HTTPS к ALB. Сертификат выдаёт Certificate Manager. Gwin направляет запросы `/api` и `/health` на Gateway, порт 8080. [Gwin](https://yandex.cloud/en/docs/application-load-balancer/tools/gwin/).
- Внутренние сервисы общаются по Kubernetes DNS. Identity слушает 8081, Restaurant — 8082, Availability — 8083, Booking — 8084, Feedback — 8085. Booking проверяет пользователя и ресторан, затем резервирует слот через Availability.
- Kubernetes API, PostgreSQL и Kafka доступны по приватной сети. Администратор подключается через VPN, CI runner находится в VPC. Доступ ограничивают группы безопасности VPC и NetworkPolicy. Учётные данные хранятся в Kubernetes Secrets. [Группы безопасности](https://yandex.cloud/en/docs/managed-kubernetes/operations/connect/security-groups) · [NetworkPolicy](https://yandex.cloud/en/docs/managed-kubernetes/concepts/network-policy).
- Grafana открывается в браузере по адресу `https://grafana.ops.<домен>` через VPN. Приватный DNS указывает на внутренний Network Load Balancer. Он передаёт TCP-трафик с 443 на 3000, TLS завершается в Grafana. [Внутренний балансировщик](https://yandex.cloud/en/docs/managed-kubernetes/operations/create-load-balancer) · [HTTPS в Grafana](https://grafana.com/docs/grafana/latest/setup-grafana/set-up-https/).

## Данные и восстановление

PostgreSQL хранит пользователей в `auth_db`, рестораны и меню в `restaurant_db`, слоты и резервы в `availability_db`, бронирования в `booking_db`, отзывы в `feedback_db`. Kafka передаёт события между сервисами. Сейчас ошибки публикации пишутся в лог. Чтобы повторять отправку после сбоя, нужен outbox в той же транзакции, что и изменение данных. Потребитель должен хранить обработанные `eventId`, чтобы повторная доставка не меняла результат операции. [KafkaEventBus](../../labs/lab2/shared/src/main/kotlin/com/restaurant/shared/events/KafkaEventBus.kt).

| Отказ | Что происходит |
| --- | --- |
| Pod, узел или одна зона | ALB исключает недоступные экземпляры Gateway после проверки `/health`. До этого возможны ошибки запросов. Kubernetes запускает замену на доступных узлах. |
| Основной узел PostgreSQL | Управляемый сервис повышает реплику до основного узла. Приложение переоткрывает соединения. Перед повтором записи проверяется результат исходной операции. |
| Брокер Kafka | При двух репликах в ISR запись продолжается. Если ISR меньше двух, продюсер получает ошибку. После восстановления ожидающие события можно отправить из outbox. |
| Потеря данных | PostgreSQL восстанавливается в отдельный кластер через PITR. Перед включением записи сверяются бронирования и резервы. |

Цели восстановления — потеря не более 24 часов данных (RPO) и возврат в работу за 2 часа (RTO). История PITR хранится 14 дней, отдельная зашифрованная копия выгружается в Object Storage раз в сутки. Ошибки API, состояние pod и отставание потребителей Kafka отслеживаются в Prometheus и Grafana. [Восстановление PostgreSQL](https://yandex.cloud/en/docs/managed-postgresql/concepts/backup) · [Отказоустойчивость Kafka](https://yandex.cloud/en/docs/managed-kafka/concepts/ha-cluster).
