# Технический дизайн облачной инфраструктуры

Документ про проектирование инфраструктуры для микросервисного приложения:
архитектурные решения, облачные ресурсы, сеть, отказоустойчивость,
масштабирование, безопасность, стоимость.

Это **дизайн**, а не реализация. Реализация — в
[развёртывании в Kubernetes](kubernetes-deployment.md).

---

## 1. Что нужно спроектировать

| Раздел | Вопросы |
|---|---|
| Контекст | что за приложение, сервисы, пользователи |
| Архитектура | диаграмма компонентов, потоки данных |
| Облачные ресурсы | compute, managed БД, managed MQ, storage, LB, DNS |
| Сеть | VPC, подсети, security groups, ingress/egress |
| Отказоустойчивость | зоны, реплики, RPO/RTO |
| Масштабирование | HPA, stateless/stateful |
| Безопасность | секреты, TLS, IAM |
| Наблюдаемость | метрики, логи, трейсы |
| Стоимость | оценка, что можно выключить |
| CI/CD | как доставляется код |

---

## 2. Модели облака

| Модель | Вы управляете | Пример |
|---|---|---|
| IaaS | ОС и выше | VM в Yandex Compute |
| PaaS | только код | Managed Kubernetes |
| FaaS | только функцию | Cloud Functions, Lambda |
| SaaS | ничем | Sentry Cloud, Grafana Cloud |

**Managed vs self-hosted:** managed PostgreSQL — провайдер делает бэкапы,
патчи, failover. Для курсового проекта это главный аргумент в пользу облака.

---

## 3. Stateless и stateful

**Stateless** — сервис не хранит состояние между запросами. Легко
масштабируется и перезапускается.

**Stateful** — хранит данные (БД, очередь). Нужны persistent volumes, особый
порядок старта, репликация.

В дизайне это разделяется:

| Тип | Что | Как разворачивать |
|---|---|---|
| Stateless | gateway, auth, restaurant, reservation, review | Deployment + HPA |
| Stateful | 4 × PostgreSQL, RabbitMQ | StatefulSet или managed-сервис |

---

## 4. Целевая архитектура

```
                    ┌──────────────── Internet ────────────────┐
                    │                                          │
              ┌─────▼──────┐        ┌──────────────────┐      │
              │ Cloud LB   │        │  Ingress (nginx) │      │
              │ (L7, TLS)  │───────►│  TLS termination │      │
              └────────────┘        └────────┬─────────┘      │
                                             │                │
        ┌────────────────────────────────────┼────────────────┐
        │  Kubernetes cluster (2-3 zones)    │                │
        │                          ┌─────────▼────────┐       │
        │                          │ gateway (Deploy) │       │
        │                          │ HPA 2..6         │       │
        │                          └─────────┬────────┘       │
        │        ┌───────────────┬───────────┼───────────┐     │
        │        ▼               ▼           ▼           ▼     │
        │  auth-user-svc  restaurant-svc  reservation  review  │
        │  (Deploy, HPA)  (Deploy, HPA)   (Deploy)   (Deploy)  │
        │        │               │           │           │     │
        └────────┼───────────────┼───────────┼───────────┼─────┘
                 ▼               ▼           ▼           ▼
          ┌───────────┐   ┌───────────┐  ┌────────┐ ┌────────┐
          │ Managed   │   │ Managed   │  │ Managed│ │ Managed│
          │ PG auth   │   │ PG rest   │  │ PG res │ │ PG rev │
          └───────────┘   └───────────┘  └────────┘ └────────┘
                 │
                 └──► Managed RabbitMQ
```

---

## 5. Решения и обоснования

| Решение | Почему |
|---|---|
| Managed Kubernetes | требование курса, HPA «из коробки» |
| Cloud LB + Ingress | TLS, один вход, health checks на уровне LB |
| Отдельная managed PG на сервис | database per service, managed бэкапы и failover |
| Stateless Deployments + HPA | горизонтальное масштабирование |
| Managed RabbitMQ | не администрировать кластер очередей |
| Secrets в K8s Secret / Vault | не хранить в Git |
| Prometheus + Grafana в кластере | стек мониторинга переезжает в облако |
| Object Storage для фото | не тащить картинки через pod |

---

## 6. Отказоустойчивость

| Механизм | Что даёт |
|---|---|
| Поды в 2–3 зонах (`topologySpreadConstraints`) | отказ зоны не роняет сервис |
| `PodDisruptionBudget` (min 1) | плановое обслуживание не убивает всё |
| `livenessProbe` / `readinessProbe` на `/health` | k8s знает, когда перезапускать и когда не пускать трафик |
| `resource requests/limits` | HPA корректно считает загрузку |
| Managed PG с PITR | RPO ≈ 5 минут |
| Stateless-слой | RTO ≈ время рестарта пода |

### RPO и RTO

**RPO** (Recovery Point Objective) — сколько данных допустимо потерять.
**RTO** (Recovery Time Objective) — сколько времени допустим простой.

| Сценарий | RPO | RTO |
|---|---|---|
| Падение пода | 0 (stateless) | 10–20 с |
| Падение БД (managed, failover) | ~5 мин | 30–60 с |
| Падение зоны | 0 | 1–2 мин |
| Падение региона | ~5 мин | 15–30 мин |

---

## 7. Масштабирование

### 7.1 Горизонтальное (HPA)

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: gateway
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: gateway
  minReplicas: 2
  maxReplicas: 6
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
```

Условия: metrics-server в кластере и `requests.cpu` у контейнера.

### 7.2 Вертикальное

`VerticalPodAutoscaler` подбирает `requests`/`limits`. Не заменяет HPA.

### 7.3 Кластерное

`Cluster Autoscaler` добавляет узлы, когда поды не помещаются.

---

## 8. Безопасность

| Мера | Как |
|---|---|
| NetworkPolicy default deny | запретить всё, разрешить явно |
| RBAC | минимальные права ServiceAccount |
| Секреты | K8s Secret + шифрование, или Vault / External Secrets |
| TLS везде | LB → Ingress → сервисы (mTLS в service mesh) |
| `runAsNonRoot`, `readOnlyRootFilesystem` | контейнер не root |
| Ограничение внешних портов | наружу только Ingress |

---

## 9. Наблюдаемость в облаке

Тот же стек, что и локально:

- **Prometheus** — метрики подов и узлов;
- **Loki** — логи;
- **Grafana** — дашборды и алерты;
- **Alertmanager** — маршрутизация алертов;
- **Tempo / Jaeger** — трейсы (опционально).

Метрики кластера: `kube-state-metrics` + `node-exporter` + `metrics-server`.

---

## 10. Стоимость

Что учитывать:

- **compute** — узлы кластера (постоянно);
- **managed БД** — по размеру и IOPS;
- **managed MQ** — по размеру и количеству соединений;
- **LB** — фиксированная ставка;
- **object storage** — по объёму;
- **трафик** — egress.

Что можно выключить в учебном стенде: multi-zone, read replicas, autoscaling
до минимума, managed MQ → self-hosted в кластере.

---

## 11. On-premise vs облако

| Критерий | On-premise (наш стенд) | Облако |
|---|---|---|
| Стоимость | железо один раз | по подписке |
| Отказоустойчивость | SPOF (один сервер) | зоны, реплики |
| Масштабирование | ограничено железом | эластичное |
| Бэкапы | сам | managed |
| Сложность | ниже | выше (IAM, сеть, биллинг) |

Учебный стенд на одном сервере — это **честное ограничение**: для устранения
SPOF нужен multi-node кластер, что выходит за рамки доступного железа.

---

## 12. Структура отчёта

1. Титульный лист.
2. Контекст и требования (SLA 99.9%, p95 < 300 мс).
3. Архитектура (диаграмма).
4. Таблица ресурсов с обоснованием.
5. Сетевая схема (VPC, подсети, security groups).
6. Отказоустойчивость и RPO/RTO.
7. Масштабирование.
8. Безопасность.
9. Наблюдаемость.
10. Стоимость.
11. CI/CD.
12. Риски и ограничения.
13. Вывод.

---

## 13. Частые ошибки в дизайне

| Ошибка | Почему плохо |
|---|---|
| «Будем использовать Kubernetes» без деталей | нет ресурсов, сети, отказоустойчивости |
| Реплики БД на одном узле | не защищает от отказа узла |
| Секреты в ConfigMap | они видны всем |
| HPA без `requests.cpu` | не работает |
| «SLA 99.99%» на одном сервере | нереалистично |
| Нет RPO/RTO | нельзя проверить восстановление |
| Нет оценки стоимости | дизайн не защитим |

---

## См. также

- [Архитектура приложения и сервисы](architecture-and-services.md)
- [Развёртывание в Kubernetes](kubernetes-deployment.md)
- [CI/CD и автодеплой](ci-cd-autodeploy.md)
