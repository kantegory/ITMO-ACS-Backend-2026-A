#import "../../../.report/template.typ": *
#show: report.with(title: "ЛР7: Облачное развёртывание веб-приложения (Kubernetes)")

= Задача

Настроить развёртывание и оркестрацию микросервисного сервиса аренды недвижимости
(5 Go-сервисов, PostgreSQL, RabbitMQ) в Kubernetes согласно техническому дизайну из ДЗ7.

Стек: Kubernetes 1.37 (kind 0.33), kustomize, Helm 4, ingress-nginx, cert-manager,
metrics-server, kube-prometheus-stack (Prometheus + Grafana), blackbox-exporter, Loki + Promtail.

= Стенд: kind вместо Managed Kubernetes

В ДЗ7 спроектирован кластер Yandex Managed Service for Kubernetes в трёх зонах доступности.
Платного облачного аккаунта нет, поэтому кластер развёрнут локально в *kind* (Kubernetes in
Docker) так, чтобы модель отказов совпадала с облачной: три рабочие ноды получили метки зон
`topology.kubernetes.io/zone=ru-central1-a/b/d`, как узлы в облаке. Манифесты приложения
от облака не зависят — в Managed Kubernetes применяются те же `k8s/base`, меняется только
оверлей (реестр образов, домен, ClusterIssuer Let's Encrypt).

#figure(
  table(
    columns: (1fr, 1fr),
    align: left,
    table.header([*Дизайн ДЗ7 (Yandex Cloud)*], [*Локальный стенд ЛР7 (kind)*]),
    [Managed Kubernetes, узлы в 3 зонах], [1 control-plane + 3 воркера с метками зон],
    [Network Load Balancer + ingress-nginx], [ingress-nginx на control-plane, `hostPort` 80/443],
    [Let's Encrypt, домен `rental.zzisst.space`], [cert-manager, локальный CA, `rental.localtest.me`],
    [Managed PostgreSQL], [StatefulSet `postgres` (PVC local-path)],
    [RabbitMQ на сетевых дисках], [StatefulSet `rabbitmq` (PVC local-path)],
    [Container Registry], [образы собираются на хосте и загружаются в ноды (`kind load`)],
    [Lockbox → Secret], [`kubectl create secret` из скрипта, вне git],
    [Monitoring + Object Storage для логов], [kube-prometheus-stack, Loki (filesystem)],
  ),
  caption: [Соответствие дизайна и стенда],
)

`*.localtest.me` — публичная DNS-зона, которая резолвится в `127.0.0.1`, поэтому ingress
доступен по имени без правки `/etc/hosts`.

= Структура проекта

```
lab7/
├── kind/cluster.yaml        # 4 ноды, метки зон, hostPort 80/443
├── helm/                    # values шести чартов
├── k8s/
│   ├── cluster/             # ClusterIssuer'ы cert-manager
│   ├── base/                # namespace, ConfigMap, Ingress
│   │   ├── postgres/        # StatefulSet + init.sh (4 базы)
│   │   ├── rabbitmq/        # StatefulSet
│   │   └── services/        # Deployment + Service + PDB
│   └── overlays/
│       ├── local/           # теги образов для kind
│       └── gitops/          # образы GHCR, управляет Argo CD (ДЗ8)
└── scripts/                 # up, build-images, deploy-app,
                             # create-secrets, checks, down
```

Весь стенд поднимается одной командой `./scripts/up.sh` (идемпотентна: `helm upgrade
--install`, `kubectl apply`), удаляется — `./scripts/down.sh`. Версии чартов закреплены
в начале скрипта.

= Манифесты приложения

== Сервисы

Каждый из пяти сервисов описан тройкой Deployment + Service + PodDisruptionBudget.
Общие для всех сервисов решения:

#figure(
  table(
    columns: (auto, 1fr),
    align: left,
    table.header([*Настройка*], [*Зачем*]),
    [2 реплики, `topologySpreadConstraints` по зоне], [реплики в разных зонах: потеря зоны не останавливает сервис],
    [`RollingUpdate`, `maxSurge: 1`, `maxUnavailable: 0`], [при выкатке число готовых реплик не падает ниже двух],
    [`PodDisruptionBudget minAvailable: 1`], [drain ноды или обновление узлов не выселяет последнюю реплику],
    [`startupProbe` и `livenessProbe` (TCP)], [перезапуск только зависшего процесса; падение БД не вызывает лавину рестартов],
    [`readinessProbe`: HTTP `/health` или нативная gRPC-проба], [трафик идёт только на готовые поды; gRPC-сервисы отвечают `NOT_SERVING` без БД],
    [`preStop: sleep 5`, `terminationGracePeriodSeconds: 20`], [под убирается из Endpoints раньше, чем получает SIGTERM — нет ошибок при выкатке],
    [`requests 50m/32Mi`, `limits 500m/128Mi`], [планирование по ресурсам и защита ноды от «шумного соседа» (тюнинг — ЛР8)],
    [`runAsNonRoot`, `readOnlyRootFilesystem`, `drop: ALL`, seccomp], [минимальные права контейнера],
    [initContainer `wait-for-postgres` (`pg_isready`)], [сервис не стартует раньше БД и не уходит в CrashLoopBackOff],
  ),
  caption: [Общие настройки Deployment],
)

Фрагмент манифеста booking-service (gRPC-сервис):

```yaml
strategy:
  type: RollingUpdate
  rollingUpdate: { maxSurge: 1, maxUnavailable: 0 }
...
startupProbe:   { tcpSocket: { port: grpc }, periodSeconds: 2, failureThreshold: 30 }
livenessProbe:  { tcpSocket: { port: grpc }, periodSeconds: 10, failureThreshold: 3 }
readinessProbe: { grpc: { port: 9083 }, periodSeconds: 5, failureThreshold: 3 }
lifecycle:
  preStop: { exec: { command: ["sleep", "5"] } }
resources:
  requests: { cpu: 50m, memory: 32Mi }
  limits:   { cpu: 500m, memory: 128Mi }
```

== Конфигурация и секреты

Несекретные параметры (адреса БД и сервисов, окружение Sentry) лежат в ConfigMap `app-config`,
секреты (пароли PostgreSQL и RabbitMQ, `JWT_SECRET`, `SENTRY_DSN`) — в Secret `app-secrets`,
который создаёт `scripts/create-secrets.sh` со случайными значениями (`openssl rand`); в git
секретов нет. Строка подключения к RabbitMQ собирается подстановкой
`amqp://rental:$(RABBITMQ_PASSWORD)@rabbitmq:5672/`.

== Данные

PostgreSQL и RabbitMQ — StatefulSet'ы с PVC. Скрипт `init.sh` (ConfigMap из kustomize
`configMapGenerator`) создаёт четыре базы (`user_db`, `property_db`, `booking_db`, `chat_db`),
миграции сервисов применяются из ConfigMap'а. В облаке PostgreSQL заменяется на Managed
PostgreSQL из ДЗ7, и меняется только `DB_HOST` в ConfigMap.

== Внешний доступ

Ingress `rental` направляет `rental.localtest.me` на api-gateway, сертификат выпускает
cert-manager (аннотация `cert-manager.io/cluster-issuer: rental-ca`), HTTP перенаправляется
на HTTPS (308), на ingress включён лимит `20 rps` на клиента. В облачном оверлее меняется только
ClusterIssuer на `letsencrypt-prod` (пример есть в `cert-issuer.yaml`) и домен.

= Инфраструктурные компоненты

#figure(
  table(
    columns: (auto, auto, 1fr),
    align: left,
    table.header([*Чарт*], [*Версия*], [*Назначение*]),
    [ingress-nginx], [4.15.0], [вход в кластер, метрики через ServiceMonitor],
    [cert-manager], [v1.21.2], [TLS-сертификаты для ingress],
    [metrics-server], [3.13.1], [`kubectl top`, метрики для HPA (ЛР8)],
    [kube-prometheus-stack], [96.1.0], [Prometheus, Grafana, node-exporter, kube-state-metrics],
    [prometheus-blackbox-exporter], [12.0.0], [проверки `/health` (HTTP), gRPC health, TCP до БД и брокера],
    [loki / promtail], [7.6.0 / 6.17.0], [логи всех контейнеров кластера],
  ),
  caption: [Компоненты кластера],
)

Дашборд из ЛР6 переиспользован без изменений: он кладётся в ConfigMap с меткой
`grafana_dashboard`, и sidecar Grafana подхватывает его автоматически. Цели blackbox-exporter
указаны через DNS-имена сервисов в кластере (`http://user-service.rental.svc:8081/health` и т.д.).

= Развёртывание

```bash
./scripts/up.sh
# 1. kind create cluster, секреты
# 2. ingress-nginx, cert-manager, metrics-server, ClusterIssuer
# 3. kube-prometheus-stack, blackbox, loki, promtail, дашборд ЛР6
# 4. сборка образов + kind load
# 5. deploy-app.sh: миграции, kubectl apply -k, ожидание rollout
```

#figure(
  ```
  NAME              KIND         READY  IMAGE
  api-gateway       Deployment   2/2    rental/api-gateway:lab7
  booking-service   Deployment   2/2    rental/booking-service:lab7
  chat-service      Deployment   2/2    rental/chat-service:lab7
  property-service  Deployment   2/2    rental/property-service:lab7
  user-service      Deployment   2/2    rental/user-service:lab7
  postgres          StatefulSet  1/1    postgres:16-alpine
  rabbitmq          StatefulSet  1/1    rabbitmq:3.13-management-alpine
  
  PDB                MIN-AVAILABLE   ALLOWED-DISRUPTIONS
  api-gateway        1               1
  booking-service    1               1
  chat-service       1               1
  property-service   1               1
  user-service       1               1
  
  INGRESS   CLASS   HOST                  TLS-SECRET
  rental    nginx   rental.localtest.me   rental-tls
  ```,
  caption: [Ресурсы namespace `rental` (`kubectl get deploy,sts,pdb,ingress`)],
  kind: image,
)

Проверка снаружи кластера:

```
/health                      200
/api/v1/properties?limit=1   200
/api-docs/index.html         200
/openapi.yaml                200
http:// → https            308 https://rental.localtest.me/health
grafana /api/health          200
issuer=CN=rental-local-ca     (сертификат от cert-manager)
```

= Проверки отказоустойчивости

Сценарии реализованы в `scripts/checks.sh`. Во время каждого сценария в фоне раз в 0,2 с
выполняется запрос `GET /api/v1/properties?limit=1` через ingress, после сценария выводится
число ответов, отличных от 200.

== Удаление пода

Под user-service удаляется вручную; ReplicaSet создаёт замену, readiness-проба не пускает на
неё трафик до готовности, вторая реплика продолжает обслуживать запросы.

```
NAME                          READY STATUS       AGE   NODE
user-service-59984c7fd-d29t4  1/1   Running      64s   rental-worker2
user-service-59984c7fd-sv5jz  1/1   Running      64s   rental-worker3
pod "user-service-59984c7fd-d29t4" deleted from rental namespace
NAME                          READY STATUS       AGE
user-service-59984c7fd-d29t4  1/1   Terminating  66s
user-service-59984c7fd-lzpf8  0/1   Running      2s
user-service-59984c7fd-sv5jz  1/1   Running      66s
deployment "user-service" successfully rolled out
запросов:        8, не 200: 0
NAME                          READY STATUS       AGE   NODE
user-service-59984c7fd-d29t4  1/1   Terminating  67s   rental-worker2
user-service-59984c7fd-lzpf8  1/1   Running      3s    rental-worker2
user-service-59984c7fd-sv5jz  1/1   Running      67s   rental-worker3
```

== Выкатка новой версии и откат

Образ api-gateway меняется на `v2` (версия сборки отдаётся в `/health`), затем выполняется
`kubectl rollout undo`. `maxUnavailable: 0` и `preStop` дают выкатку без ошибок.

```
до выкатки: /health version=lab7
deployment.apps/api-gateway image updated
deployment.apps/api-gateway annotated
deployment "api-gateway" successfully rolled out
запросов:       26, не 200: 0
после выкатки: /health version=v2
deployment.apps/api-gateway 
REVISION  CHANGE-CAUSE
3         <none>
4         v2: новая версия api-gateway
deployment.apps/api-gateway rolled back
deployment "api-gateway" successfully rolled out
запросов:       26, не 200: 0
после undo: /health version=lab7
rental/api-gateway:lab7
```

== Drain ноды

Выбирается нода с репликой api-gateway, на которой нет PostgreSQL и RabbitMQ: в kind их PVC
привязаны к ноде (в облаке это managed-сервис и сетевые диски).
`kubectl drain` выселяет поды с учётом PDB, реплики переезжают на другие ноды.

```
нода: rental-worker2 (stateful-сервисы на: rental-worker3 rental-worker)
node/rental-worker2 cordoned
pod/loki-0 evicted
pod/api-gateway-d8d75d9cb-db6mk evicted
pod/chat-service-ccfcd48b5-zs5kv evicted
pod/user-service-59984c7fd-lzpf8 evicted
pod/property-service-79c77b4885-n7p8w evicted
pod/booking-service-678474c48f-7blrn evicted
pod/api-gateway-69ff8cf7bd-s2768 evicted
node/rental-worker2 drained
NAME                          READY STATUS       AGE   NODE
api-gateway-69ff8cf7bd-jf4hd  1/1   Running      6s    rental-worker
api-gateway-69ff8cf7bd-ld9s4  1/1   Running      14s   rental-worker3
user-service-59984c7fd-h76vb  0/1   Init:0/1     7s    rental-worker
user-service-59984c7fd-sv5jz  1/1   Running      2m2s  rental-worker3
запросов:       28, не 200: 0
node/rental-worker2 uncordoned
partitioned roll out complete: 1 new pods have been updated...
```

#figure(
  table(
    columns: (1fr, auto, auto),
    align: (left, center, center),
    table.header([*Сценарий*], [*Запросов*], [*Не 200*]),
    [удаление пода user-service], [8], [0],
    [выкатка api-gateway v2], [26], [0],
    [rollout undo], [26], [0],
    [drain ноды], [28], [0],
  ),
  caption: [Доступность во время проверок],
)

= Мониторинг в кластере

#shot(image("../docs/lab7-grafana-health.png"), [Дашборд ЛР6 в кластере: проверки blackbox по DNS-именам сервисов, ресурсы четырёх нод])

#shot(image("../docs/lab7-grafana-pods.png"), [Стандартный дашборд kube-prometheus-stack: потребление CPU и памяти подами namespace `rental`])

#shot(image("../docs/lab7-grafana-logs.png"), [Логи подов `rental` из Loki на том же дашборде])

= Проблемы и решения

- *Сервисы уходили в CrashLoopBackOff* при первом запуске: PostgreSQL ещё инициализировал базы,
  а сервисы падали на `db.Ping`. Решение — initContainer `wait-for-postgres` с `pg_isready`.
- *Ошибки при выкатке*: без `preStop` под получал SIGTERM раньше, чем ingress-nginx убирал его
  из upstream'ов, и часть запросов уходила в остановленный процесс. Добавлены `preStop: sleep 5`
  и `terminationGracePeriodSeconds: 20`.
- *Порядок установки чартов*: ServiceMonitor ingress-nginx требует CRD из kube-prometheus-stack,
  поэтому ingress-nginx ставится дважды — сначала без ServiceMonitor, после kube-prometheus-stack —
  с ним.
- *Drain ноды с Loki*: PVC local-path привязан к ноде, и выселенный `loki-0` ждал `uncordon`,
  а Promtail в это время не мог отправить логи (буферизует и досылает). Из сценария drain исключены
  ноды с PostgreSQL и RabbitMQ, а после `uncordon` скрипт дожидается готовности Loki; в облаке
  тома сетевые, и ограничения нет.
- *Найденные баги приложения* (при документировании API в ДЗ9): property-service принимал пустое
  объявление, booking-service отдавал даты в формате `2027-03-10T00:00:00Z` вместо `2027-03-10`.
  Оба исправлены, покрыты тестами и выкачены в кластер через rolling update.

= Вывод

Сервис аренды недвижимости развёрнут в Kubernetes по дизайну ДЗ7: 5 сервисов по 2 реплики
в трёх зонах, PostgreSQL и RabbitMQ, вход через ingress-nginx с TLS от cert-manager,
мониторинг и логи из ЛР6 перенесены в кластер. Проверки показали, что удаление пода, выкатка
с откатом и drain ноды проходят без ошибок для клиентов. Облачное развёртывание отличается
только оверлеем: реестром образов, доменом, ClusterIssuer и внешней БД.
