# Развёртывание в Kubernetes

Полный гайд: все команды, манифесты, проверки и разбор ошибок при развёртывании
приложения в кластере k3d/K3s.

---

## 1. Что получится

| Что | Где |
|---|---|
| Кластер | k3d, 1 server + 1 agent |
| Namespace | `restaurant` |
| Приложение | gateway (8010) → 4 сервиса (8001–8004) |
| БД | 4 × PostgreSQL на PVC |
| Очередь | RabbitMQ |
| Мониторинг | Prometheus, Loki, Promtail, node-exporter, blackbox, Grafana 10.4 |
| Автоскейлинг | HPA 1→3 по CPU 70% |
| Бэкап | CronJob `pg_dump` раз в сутки |

---

## 2. Подготовка

### 2.1 PATH для k3d

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
source ~/.bashrc
hash -r
k3d version
```

### 2.2 Освободить ресурсы

Сервер с 8 ГБ RAM и HDD: если одновременно работают Compose-стек и старый
кластер — тормозит всё.

```bash
free -h
ps -eo pid,ppid,cmd,%mem,%cpu --sort=-%cpu | head -n 11

cd /opt/myproject/project
docker compose stop          # данные в томах сохраняются

k3d cluster list
k3d cluster delete rental    # старые кластеры
```

---

## 3. Создание кластера

```bash
k3d cluster create restaurant-booking \
  --api-port 6445 \
  -p "127.0.0.1:8010:8000@loadbalancer" \
  --agents 1 \
  --k3s-arg "--disable=traefik@server:0"

kubectl get nodes
```

| Флаг | Зачем |
|---|---|
| `--api-port 6445` | порт Kubernetes API на хосте |
| `-p "127.0.0.1:8010:8000@loadbalancer"` | внешний 8010 → 8000 пода |
| `--agents 1` | один worker-узел |
| `--disable=traefik@server:0` | свой gateway вместо Ingress |

Ожидаемо:

```
k3d-restaurant-booking-agent-0    Ready    <none>          v1.35.5+k3s1
k3d-restaurant-booking-server-0   Ready    control-plane   v1.35.5+k3s1
```

> `Bind for 127.0.0.1:8010 failed: port is already allocated` — порт занят,
> проверь `sudo ss -tlnp | grep ':8010 '`.

---

## 4. Образы

```bash
cd /opt/myproject/project
git pull
docker compose build
```

```bash
k3d image import \
  restaurant-booking-gateway:latest \
  restaurant-booking-auth-user-service:latest \
  restaurant-booking-restaurant-service:latest \
  restaurant-booking-reservation-service:latest \
  restaurant-booking-review-service:latest \
  -c restaurant-booking
```

Образы инфраструктуры:

```bash
k3d image import \
  prom/prometheus:latest prom/blackbox-exporter:latest prom/node-exporter:latest \
  grafana/grafana:10.4.19 grafana/loki:latest grafana/promtail:latest \
  postgres:16-alpine rabbitmq:3-management-alpine \
  -c restaurant-booking
```

### Если `content digest ... not found`

Баг k3d на multi-arch образах. Обход через tar + `ctr`:

```bash
docker save grafana/grafana:10.4.19 -o /tmp/grafana.tar
docker cp /tmp/grafana.tar k3d-restaurant-booking-server-0:/tmp/grafana.tar
docker cp /tmp/grafana.tar k3d-restaurant-booking-agent-0:/tmp/grafana.tar
docker exec k3d-restaurant-booking-server-0 ctr -n k8s.io images import /tmp/grafana.tar
docker exec k3d-restaurant-booking-agent-0  ctr -n k8s.io images import /tmp/grafana.tar
docker exec k3d-restaurant-booking-server-0 ctr -n k8s.io images ls | grep grafana
```

### Если `container is marked for removal and cannot be started`

```bash
docker rm -f k3d-restaurant-booking-tools
```

---

## 5. Namespace и секреты

```bash
kubectl create namespace restaurant

kubectl -n restaurant create secret generic app-secrets \
  --from-env-file=.env \
  --dry-run=client -o yaml | kubectl apply -f -

kubectl -n restaurant get secret app-secrets
```

Секреты **не хранятся в репозитории**. При изменении `.env` повтори команду —
`kubectl apply` обновит Secret.

---

## 6. Манифесты

| Файл | Объекты |
|---|---|
| `00-namespace.yaml` | Namespace |
| `02-databases.yaml` | 4 × PVC + PostgreSQL, RabbitMQ |
| `03-services.yaml` | 4 микросервиса + Services |
| `04-gateway.yaml` | gateway + LoadBalancer |
| `05-monitoring.yaml` | Prometheus, Loki, Promtail, node-exporter, blackbox, Grafana + ConfigMap |
| `06-hpa.yaml` | 5 × HPA |
| `07-backup.yaml` | PVC + CronJob |

### 6.1 Базы данных

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: auth-db
spec:
  replicas: 1
  strategy: { type: Recreate }
  template:
    spec:
      containers:
        - name: postgres
          image: postgres:16-alpine
          env:
            - name: POSTGRES_DB
              valueFrom: { secretKeyRef: { name: app-secrets, key: AUTH_DB_NAME } }
            - name: POSTGRES_USER
              valueFrom: { secretKeyRef: { name: app-secrets, key: AUTH_DB_USER } }
            - name: POSTGRES_PASSWORD
              valueFrom: { secretKeyRef: { name: app-secrets, key: AUTH_DB_PASSWORD } }
            - name: POSTGRES_HOST_AUTH_METHOD
              value: md5
            - name: PGDATA
              value: /var/lib/postgresql/data/pgdata
```

`POSTGRES_HOST_AUTH_METHOD=md5` — обязательна. Без неё образ создаёт
`pg_hba.conf`, разрешающий подключения только с 127.0.0.1, и поды сервисов
(адреса 10.42.x.x) получают `no pg_hba.conf entry`.

`strategy: Recreate` — PostgreSQL нельзя обновлять rolling.

### 6.2 Микросервисы

```yaml
containers:
  - name: restaurant-service
    image: restaurant-booking-restaurant-service:latest
    imagePullPolicy: Never
    env:
      - { name: DB_HOST, value: restaurant-db }
      - name: RABBITMQ_USER
        valueFrom: { secretKeyRef: { name: app-secrets, key: RABBITMQ_USER } }
      - name: RABBITMQ_PASS
        valueFrom: { secretKeyRef: { name: app-secrets, key: RABBITMQ_PASS } }
      - name: RABBITMQ_URL
        value: "amqp://$(RABBITMQ_USER):$(RABBITMQ_PASS)@rabbitmq:5672"
    readinessProbe:
      httpGet: { path: /health, port: 8002 }
```

`imagePullPolicy: Never` — образ импортирован, из registry не тянуть.

### 6.3 Gateway

```yaml
apiVersion: v1
kind: Service
metadata:
  name: gateway
spec:
  type: LoadBalancer
  selector: { app: gateway }
  ports:
    - { port: 8000, targetPort: 8000 }
```

---

## 7. Применение

```bash
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/02-databases.yaml
kubectl apply -f k8s/03-services.yaml
kubectl apply -f k8s/04-gateway.yaml
kubectl apply -f k8s/07-backup.yaml

kubectl -n restaurant get pods -w
```

Ожидаемо через 2–3 минуты:

```
auth-db-*               1/1   Running
auth-user-service-*     1/1   Running
gateway-*               1/1   Running
rabbitmq-*              1/1   Running
reservation-db-*        1/1   Running
reservation-service-*   1/1   Running
restaurant-db-*         1/1   Running
restaurant-service-*    1/1   Running
review-db-*             1/1   Running
review-service-*        1/1   Running
```

---

## 8. Проверка

```bash
curl -i http://127.0.0.1:8010/health
```

```
HTTP/1.1 200 OK
{"status":"ok","service":"gateway","timestamp":"..."}
```

```bash
kubectl -n restaurant exec deploy/gateway -- wget -qO- http://auth-user-service:8001/health
kubectl -n restaurant exec deploy/gateway -- wget -qO- http://restaurant-service:8002/health
kubectl -n restaurant exec deploy/gateway -- wget -qO- http://reservation-service:8003/health
kubectl -n restaurant exec deploy/gateway -- wget -qO- http://review-service:8004/health
```

С ПК:

```powershell
ssh -L 8010:127.0.0.1:8010 allah@82.179.250.71
```

---

## 9. Мониторинг

```bash
kubectl apply -f k8s/05-monitoring.yaml
kubectl -n restaurant get pods -l 'app in (prometheus,grafana,loki,promtail,node-exporter,blackbox-exporter)'
```

Grafana — два окна:

```bash
# сервер
kubectl -n restaurant port-forward svc/grafana 3000:3000
```
```powershell
# ПК
ssh -N -L 3000:127.0.0.1:3000 allah@82.179.250.71
```

`http://localhost:3000`, `admin` / `GRAFANA_PASSWORD`.

Метрики контейнеров — `metrics-server` (встроен в K3s):

```bash
kubectl top nodes
kubectl top pods -n restaurant
```

---

## 10. HPA

```bash
kubectl apply -f k8s/06-hpa.yaml
kubectl -n restaurant get hpa
```

```
NAME                  REFERENCE                        TARGETS       MINPODS  MAXPODS  REPLICAS
auth-user-service     Deployment/auth-user-service     cpu: 1%/70%   1        3        1
gateway               Deployment/gateway               cpu: 1%/70%   1        3        1
```

> Первые 1–2 минуты `cpu: <unknown>` — metrics-server ещё не собрал данные.

Если `Metrics API not available`:

```bash
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl -n kube-system patch deploy metrics-server --type=json \
  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
```

---

## 11. Бэкап

```bash
kubectl apply -f k8s/07-backup.yaml
kubectl -n restaurant create job --from=cronjob/postgres-backup backup-manual
kubectl -n restaurant logs -f job/backup-manual
```

```
Backup started at 20261206_202256
  -> auth_user_db (auth-db)
  -> restaurant_db (restaurant-db)
  -> reservation_db (reservation-db)
  -> review_db (review-db)
Backup finished:
-rw-r--r-- auth_user_db_20261206_202256.sql.gz       856
-rw-r--r-- reservation_db_20261206_202256.sql.gz    910
-rw-r--r-- restaurant_db_20261206_202256.sql.gz     1.6K
-rw-r--r-- review_db_20261206_202256.sql.gz         847
```

Посмотреть PVC с дампами:

```bash
kubectl -n restaurant run backup-viewer --rm -it --image=postgres:16-alpine \
  --overrides='{"spec":{"volumes":[{"name":"b","persistentVolumeClaim":{"claimName":"backup-data"}}],"containers":[{"name":"v","image":"postgres:16-alpine","stdin":true,"tty":true,"command":["sh"],"volumeMounts":[{"name":"b","mountPath":"/backup"}]}]}}' \
  -- sh -c 'ls -lh /backup'
```

Восстановление:

```bash
kubectl -n restaurant run restore --rm -it --image=postgres:16-alpine \
  --overrides='{"spec":{"volumes":[{"name":"b","persistentVolumeClaim":{"claimName":"backup-data"}}],"containers":[{"name":"r","image":"postgres:16-alpine","stdin":true,"tty":true,"command":["sh"],"volumeMounts":[{"name":"b","mountPath":"/backup"}]}]}}' \
  -- sh
# zcat /backup/auth_user_db_YYYYMMDD_HHMMSS.sql.gz | \
#   PGPASSWORD=<пароль> psql -h auth-db -U auth_user -d auth_user_db
```

---

## 12. Диагностика

```bash
kubectl -n restaurant get pods
kubectl -n restaurant get all
kubectl -n restaurant get svc
kubectl -n restaurant get pvc
kubectl -n restaurant get hpa
kubectl -n restaurant get events --sort-by=.lastTimestamp | tail -20

kubectl -n restaurant logs <pod> --tail=50
kubectl -n restaurant logs -l app=restaurant-service --tail=50
kubectl -n restaurant describe pod <pod>
kubectl -n restaurant exec -it <pod> -- sh

kubectl -n restaurant rollout restart deploy <name>
kubectl -n restaurant rollout status deploy <name>

kubectl -n restaurant delete pod --field-selector=status.phase=Succeeded
kubectl -n restaurant delete pod --field-selector=status.phase=Failed
```

---

## 13. Ошибки и решения

| # | Симптом | Причина | Решение |
|---|---|---|---|
| 1 | `ImagePullBackOff` | образ не импортирован | `k3d image import`, `imagePullPolicy: Never` |
| 2 | `no pg_hba.conf entry for host 10.42.x.x` | Postgres пускает только localhost | `POSTGRES_HOST_AUTH_METHOD=md5` |
| 3 | `database "auth_user_db" does not exist` | PVC подхватил старые данные | удалить PVC **и** PV |
| 4 | `user '$(RABBITMQ_USER)'` | `RABBITMQ_URL` раньше `RABBITMQ_USER` | переставить env |
| 5 | RabbitMQ в цикле рестартов | probe дольше 1 с на HDD | `timeoutSeconds: 10` |
| 6 | ConfigMap invalid (ключ с `/`) | ключ не может содержать `/` | `datasources.yml` + `mountPath` |
| 7 | blackbox `no such file config.yml` | ключ `blackbox.yml`, ищет `config.yml` | `items:` с `path: config.yml` |
| 8 | cAdvisor `RunContainerError` | k3d не разрешает privileged | удалить, использовать metrics-server |
| 9 | Grafana по 2 минуты | `grafana-apiserver` в v12 | зафиксировать 10.4.19 |
| 10 | дашборд пустой | формат Grafana 13 | конвертировать в `panels` |
| 11 | «No data» в панелях | панели ссылаются на uid | задать `uid: prometheus` |
| 12 | `Connection refused` в SSH | не запущен port-forward | запустить в отдельном окне |
| 13 | сервер тормозит | swap, лишние кластеры | `docker compose stop`, `k3d cluster delete` |

### 13.1 Почему PVC удалять вместе с PV

`local-path` создаёт PV динамически и при удалении PVC переводит его в
`Released`, **не удаляя данные**. Новый PVC может подхватить старый PV.

```bash
kubectl -n restaurant delete pvc --all
kubectl get pv | grep restaurant | awk '{print $1}' | xargs -r kubectl delete pv
```

---

## 14. Полный сброс

```bash
kubectl delete namespace restaurant
k3d cluster delete restaurant-booking

k3d cluster create restaurant-booking \
  --api-port 6445 \
  -p "127.0.0.1:8010:8000@loadbalancer" \
  --agents 1 \
  --k3s-arg "--disable=traefik@server:0"

# импорт всех образов (см. раздел 4)

cd /opt/myproject/project
kubectl create namespace restaurant
kubectl -n restaurant create secret generic app-secrets \
  --from-env-file=.env --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f k8s/
```

> После `k3d cluster delete` данные PVC **теряются** — они лежат в узлах кластера.

---

## 15. Ограничения

- Один физический хост → **SPOF**, как и в дизайне.
- `local-path` PVC привязаны к узлу.
- Loki без PVC — логи в `emptyDir`, после рестарта пропадают.
- PostgreSQL master/replica не реализовано (требует оператора и нескольких узлов).
- Sentry и алерты не настроены.

---

## См. также

- [Архитектура приложения и сервисы](architecture-and-services.md)
- [Мониторинг и логи](monitoring-and-logs.md)
- [Технический дизайн облака](cloud-technical-design.md)
- [CI/CD и автодеплой](ci-cd-autodeploy.md)
