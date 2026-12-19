# ЛР7 — развёртывание в k3d (Kubernetes)

Кластер уже создан с пробросом **8010 → 8000** на loadbalancer:

```bash
k3d cluster create restaurant-booking \
  --api-port 6445 \
  -p "127.0.0.1:8010:8000@loadbalancer" \
  --agents 1 \
  --k3s-arg "--disable=traefik@server:0"
```

## 1. Собрать и импортировать образы

```bash
cd /opt/myproject/project
docker compose build            # или docker compose --env-file .env.ci build
k3d image import \
  restaurant-booking-gateway:latest \
  restaurant-booking-auth-user-service:latest \
  restaurant-booking-restaurant-service:latest \
  restaurant-booking-reservation-service:latest \
  restaurant-booking-review-service:latest \
  -c restaurant-booking
```

## 2. Создать Secret с настоящими паролями

Секреты **не хранятся в репозитории**. Secret создаётся один раз прямо из `project/.env`:

```bash
cd /opt/myproject/project
kubectl create namespace restaurant --dry-run=client -o yaml | kubectl apply -f -

kubectl -n restaurant create secret generic app-secrets \
  --from-env-file=.env \
  --dry-run=client -o yaml | kubectl apply -f -
```

Проверить, что ключи на месте:

```bash
kubectl -n restaurant get secret app-secrets -o jsonpath='{.data}' | tr ',' '\n'
```

## 3. Применить манифесты по порядку

```bash
cd /opt/myproject/project
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/02-databases.yaml
kubectl apply -f k8s/03-services.yaml
kubectl apply -f k8s/04-gateway.yaml
kubectl apply -f k8s/06-hpa.yaml
kubectl apply -f k8s/07-backup.yaml
```

Или всё сразу (порядок задан номерами файлов):

```bash
kubectl apply -f k8s/
```

## 4. Проверить

```bash
kubectl -n restaurant get pods -w
kubectl -n restaurant get svc
kubectl -n restaurant get pvc
kubectl -n restaurant get hpa
```

Все поды должны быть `Running`, а `READY` — `1/1`.

## 5. Открыть приложение

```bash
curl -i http://127.0.0.1:8010/health
```

В браузере: `http://82.179.250.71:8010/health` (если UFW/провайдер разрешают).
Либо через SSH-туннель с ПК:

```powershell
ssh -L 8010:127.0.0.1:8010 allah@82.179.250.71
```

## 6. Мониторинг (ЛР6 в кластере)

```bash
kubectl apply -f k8s/05-monitoring.yaml
kubectl -n restaurant get pods -l app=grafana
```

Grafana доступна через port-forward:

```bash
kubectl -n restaurant port-forward svc/grafana 3000:3000
```

С ПК — через двойной туннель:

```powershell
ssh -L 3000:127.0.0.1:3000 allah@82.179.250.71
# затем на сервере: kubectl -n restaurant port-forward svc/grafana 3000:3000
```

Логин `admin`, пароль — `GRAFANA_PASSWORD` из `.env`.

## 7. Резервное копирование

CronJob `postgres-backup` запускается каждый день в 23:00 UTC (= 02:00 МСК)
и делает `pg_dump` четырёх БД в `/backup` (PVC `backup-data`).
Дампы старше 7 дней удаляются автоматически.

Проверить и запустить вручную:

```bash
kubectl -n restaurant get cronjob postgres-backup
# запустить прямо сейчас, не дожидаясь расписания
kubectl -n restaurant create job --from=cronjob/postgres-backup backup-manual
kubectl -n restaurant logs -f job/backup-manual
# посмотреть файлы
kubectl -n restaurant exec deploy/postgres-backup -- ls -lh /backup
```

Восстановить из дампа:

```bash
kubectl -n restaurant run restore --rm -it --image=postgres:16-alpine \
  --overrides='{"spec":{"volumes":[{"name":"b","persistentVolumeClaim":{"claimName":"backup-data"}}],"containers":[{"name":"restore","image":"postgres:16-alpine","stdin":true,"tty":true,"volumeMounts":[{"name":"b","mountPath":"/backup"}],"command":["sh"]}]}}' \
  -- sh
# внутри:
#   zcat /backup/auth_user_db_YYYYMMDD_HHMMSS.sql.gz | PGPASSWORD=... psql -h auth-db -U auth_user -d auth_user_db
```

## 8. Удаление

```bash
kubectl delete namespace restaurant
# или
k3d cluster delete restaurant-booking
```

## Что где

| Файл | Содержимое |
|---|---|
| `00-namespace.yaml` | namespace `restaurant` |
| `02-databases.yaml` | 4 PostgreSQL + RabbitMQ + PVC |
| `03-services.yaml` | 4 микросервиса + Services (исходник ЛР7) |
| `04-gateway.yaml` | gateway (LoadBalancer, исходник ЛР7) |
| `05-monitoring.yaml` | Prometheus, Loki, Promtail, Grafana, exporters |
| `06-hpa.yaml` | автоскейлинг по CPU |
| `07-backup.yaml` | CronJob: ежедневный pg_dump 4 БД + PVC, хранение 7 дней |
| `03-app/` | kustomize-база: копии `03`/`04` (`base-*`) + образы из GHCR, `IfNotPresent`, `imagePullSecret` |
| `overlays/prod/` | overlay для CI: подставляет тег `sha-<commit>` |
| `overlays/local/` | overlay для ручного режима: локальные образы, `Never` |
## Деплой из CI (кратко)

Полный гайд — [reports/ci-cd-cloud.md](../../reports/ci-cd-cloud.md).

Один раз:

1. GitHub → Settings → Actions → General → **Read and write permissions**.
2. На сервере — pull-secret для GHCR:

```bash
kubectl -n restaurant create secret docker-registry ghcr-pull \
  --docker-server=ghcr.io \
  --docker-username=<github-логин> \
  --docker-password=<PAT со scope read:packages>
```

Дальше каждый пуш в `main` собирает образы, пушит их в GHCR и применяет
`kubectl apply -k k8s/overlays/prod`. Ручной повтор:

```bash
cd /opt/myproject/project
./scripts/k8s-deploy.sh                       # тег = текущий коммит
./scripts/k8s-deploy.sh sha-abc123def456      # конкретный тег
```

Откат:

```bash
kubectl -n restaurant rollout undo deploy/gateway
kubectl -n restaurant rollout history deploy/gateway
```

## Ограничения (для отчёта)

- Один узел k3d → **SPOF**, как и в ДЗ7.
- `local-path` PVC привязаны к узлу; при удалении кластера данные теряются.
- Логи Loki — в `emptyDir`, после рестарта пода пропадают.
- Sentry и алерты не настроены.
- HPA работает только при наличии metrics-server (в k3s он есть).
