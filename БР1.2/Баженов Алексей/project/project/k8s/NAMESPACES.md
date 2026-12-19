# Namespace-разделение: restaurant / restaurant-data / monitoring

Почему один namespace `restaurant` был заменён на три и что это меняет.

## 1. Схема

| Namespace | Что там | Почему отдельно |
|---|---|---|
| `restaurant` | gateway + 4 микросервиса (Deployment, Service, HPA), `gateway` LoadBalancer | «бизнесовая» единица: её можно пересоздать, не трогая данные |
| `restaurant-data` | 4 × PostgreSQL (StatefulSet), RabbitMQ, бэкап (`backup-data` PVC + `postgres-backup` CronJob), Secret `app-secrets` | данные отдельно: свои квоты, свои NetworkPolicy (пускать к БД только из `restaurant`) |
| `monitoring` | Prometheus, Grafana, Loki, Promtail (DaemonSet), node-exporter (DaemonSet), blackbox-exporter, их ConfigMap и Secret `grafana-admin` | мониторинг переживает пересоздание приложения и следит за всем кластером |

`kube-system` и прочие системные неймспейсы не трогаем (в k3s там же metrics-server;
Traefik выключен, gateway — Service типа LoadBalancer).

## 2. Что поменялось в манифестах

- `00-namespace.yaml` создаёт все три namespace.
- `02-databases.yaml` — `namespace: restaurant-data`.
- `03-app/` (`base-services.yaml`, `base-gateway.yaml`) и `06-hpa.yaml` — `namespace: restaurant`.
- `05-monitoring.yaml` — `namespace: monitoring`; адреса сервисов в configs стали FQDN:
  - Prometheus → приложение и БД: `gateway.restaurant.svc.cluster.local:8000` и т. п.;
  - Promtail → Loki: `http://loki.monitoring.svc.cluster.local:3100/loki/api/v1/push`;
  - Grafana → Prometheus/Loki: `http://prometheus.monitoring.svc.cluster.local:9090`,
    `http://loki.monitoring.svc.cluster.local:3100`.
- Приложение (`restaurant`) ходит в данные (`restaurant-data`) по FQDN:
  - `DB_HOST=auth-db.restaurant-data.svc.cluster.local` и т. д.,
  - `RABBITMQ_URL=amqp://$(RABBITMQ_USER):$(RABBITMQ_PASS)@rabbitmq.restaurant-data.svc.cluster.local:5672`.
- `app-secrets` теперь **два**: полный — в `restaurant-data` (его читают БД и бэкап-job),
  и «минимальный» (`app-secrets`) в `restaurant` — только ключи, которые нужны
  микросервисам (JWT, INTERNAL_TOKEN, DB_*, RABBITMQ_*, GRAFANA_PASSWORD для
  provision-ё... Grafana живёт в monitoring и берёт пароль оттуда же из K8s-секрета,
  его создаёт `scripts/setup-namespaces.sh`).
- Pull-secret `ghcr-pull` создаётся в `restaurant` (образы приложений тянутся оттуда).

## 3. Создание namespace и секретов (один раз)

```bash
# 3 namespace
kubectl apply -f k8s/00-namespace.yaml

# полный Secret (его видят БД, backуп-job и приложение)
kubectl -n restaurant-data create secret generic app-secrets \
  --from-env-file=.env --dry-run=client -o yaml | kubectl apply -f -

# приложение: тот же Secret (пока просто дублируем, потом можно сузить до нужных ключей)
kubectl -n restaurant create secret generic app-secrets \
  --from-env-file=.env --dry-run=client -o yaml | kubectl apply -f -

# Grafana (monitoring): только пароль
kubectl -n monitoring create secret generic grafana-admin \
  --from-literal=GRAFANA_PASSWORD="$(grep '^GRAFANA_PASSWORD=' .env | cut -d= -f2)" \
  --dry-run=client -o yaml | kubectl apply -f -

# pull-secret для GHCR (если используем registry)
kubectl -n restaurant create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io --docker-username=<логин> --docker-password=<PAT read:packages>
```

## 4. Применение

```bash
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/02-databases.yaml          # restaurant-data
kubectl apply -f k8s/03-services.yaml           # restaurant
kubectl apply -f k8s/04-gateway.yaml            # restaurant
kubectl apply -f k8s/06-hpa.yaml                # restaurant
kubectl apply -f k8s/07-backup.yaml             # restaurant-data
kubectl apply -f k8s/05-monitoring.yaml         # monitoring
```

Деплой из CI применяет только overlay `k8s/overlays/prod` (namespace `restaurant`),
как и раньше; базы, мониторинг и бэкапы применяются вручную из `k8s/`.

## 5. Проверка

```bash
kubectl get ns restaurant restaurant-data monitoring
kubectl -n restaurant get pods
kubectl -n restaurant-data get pods,svc,pvc
kubectl -n monitoring get pods
# приложение реально видит БД через межнеймспейсный DNS:
kubectl -n restaurant exec deploy/gateway -- wget -qO- http://auth-user-service:8001/health
kubectl -n restaurant run dns-test --rm -it --restart=Never --image=busybox -- \
  nslookup auth-db.restaurant-data.svc.cluster.local
# Prometheus target UP:
kubectl -n monitoring port-forward svc/prometheus 9090:9090 &
curl -s http://127.0.0.1:9090/api/v1/targets | grep -o '"health":"[a-z]*"' | sort | uniq -c
```

## 6. Ограничения

- Прометеевский `kubernetes_sd_configs` не используется — target'ы статичны, поэтому
  inter-namespace адреса прописаны явно. Если появятся новые сервисы — править
  `05-monitoring.yaml`.
- `app-secrets` в `restaurant` дублирует полный секрет; в проде лучше раздать только
  нужные ключи (или External Secrets/Vault).
