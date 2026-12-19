# PostgreSQL: StatefulSet вместо Deployment

Почему 4 базы и RabbitMQ переведены на `StatefulSet`, как это устроено и что изменилось
в CI/CD.

---

## 1. Почему не Deployment

В Kubernetes `Deployment` — контроллер для **stateless**-нагрузок. Его поды
взаимозаменяемы: имена случайные (`auth-db-5b456f6d78-2pnb6`), порядок запуска/остановки
не гарантирован. Если повесить на такой Deployment `PersistentVolumeClaim`, **все реплики
смотрят в один и тот же том**: при `replicas: 2` оба PostgreSQL начнут писать в один
`PGDATA` и испортят данные.

`StatefulSet` даёт каждому поду:

- **стабильное имя** — `auth-db-0`, `auth-db-1`, ... (по номеру `ORDINAL`);
- **стабильный DNS** через headless Service (`auth-db-0.auth-db`);
- **свой PVC** через `volumeClaimTemplates` — `data-auth-db-0`, `data-auth-db-1`
  (обычный `ReadWriteOnce` на каждом);

и гарантирует порядок: следующий под создаётся только после того, как предыдущий
стал `Ready`, удаление — в обратном порядке (`podManagementPolicy: OrderedReady`).

Именно это и требуется для БД и очереди: один под — один владелец данных.

---

## 2. Что изменилось в `k8s/02-databases.yaml`

| Было (ЛР7) | Стало |
|---|---|
| `Deployment` × 4 PostgreSQL + `strategy: Recreate` | `StatefulSet` × 4, `replicas: 1`, `serviceName: <db>` |
| один PVC `<db>-data` на базу | PVC `<db>-data` остался (монтируется в `auth-db-0`) |
| headless Service уже был | headless Service оставлен |
| RabbitMQ `Deployment` **без** тома | RabbitMQ `StatefulSet` + PVC `rabbitmq-data` (`/var/lib/rabbitmq`) |

PVC для БД создаются в файле явно (для k3d это проще, чем `volumeClaimTemplates`:
`local-path` и так даёт `ReadWriteOnce`). В файле оставлен комментарий про
`volumeClaimTemplates` в варианте с репликацией.

HPA (`06-hpa.yaml`) по-прежнему только на 5 stateless-сервисов — `StatefulSet`
горизонтально не масштабируется, и это правильно.

---

## 3. Что изменилось в CI/CD

`project/scripts/k8s-deploy.sh` и `.github/workflows/deploy.yml` теперь ждут
`rollout status` и у Deployment, и у StatefulSet:

```bash
DEPLOYMENTS="gateway auth-user-service restaurant-service reservation-service review-service"
STATEFULSETS="auth-db restaurant-db reservation-db review-db rabbitmq"

for d in $DEPLOYMENTS; do
  kubectl -n restaurant rollout status deploy/$d --timeout=180s
done
for s in $STATEFULSETS; do
  kubectl -n restaurant rollout status statefulset/$s --timeout=180s
done
```

Откат (`rollout undo`) для StatefulSet тоже возможен:

```bash
kubectl -n restaurant rollout undo statefulset/auth-db
kubectl -n restaurant rollout history statefulset/auth-db
```

---

## 4. Миграция существующего кластера

Старые объекты `Deployment` автоматически `StatefulSet` не заменяют — нужно удалить
старые и применить новые. Данные в PVC при этом не удаляются (они на диске),
а `synchronize: true` в TypeORM при старте пересоздаст схему.

```bash
# 1. старые Deployment (данные на PVC остаются)
kubectl -n restaurant delete deploy auth-db restaurant-db reservation-db review-db rabbitmq

# 2. новые StatefulSet + PVC + Services
kubectl apply -f k8s/02-databases.yaml

# 3. ждём
kubectl -n restaurant rollout status statefulset/auth-db
kubectl -n restaurant rollout status statefulset/rabbitmq
```

Если PVC от старого Pod'а всё-таки не переиспользовался (например, менялся
`claimName`), жёсткий сброс — удалить PVC и PV, потом применить заново:

```bash
kubectl -n restaurant delete pvc --all
kubectl get pv | grep restaurant | awk '{print $1}' | xargs -r kubectl delete pv
kubectl apply -f k8s/02-databases.yaml
```

---

## 5. Проверка

```bash
kubectl -n restaurant get statefulset
kubectl -n restaurant get pods -l 'app in (auth-db,restaurant-db,reservation-db,review-db,rabbitmq)'
kubectl -n restaurant get pvc
# имя пода теперь предсказуемое:
kubectl -n restaurant exec auth-db-0 -- pg_isready
# RabbitMQ data переживает рестарт пода:
kubectl -n restaurant delete pod rabbitmq-0
kubectl -n restaurant rollout status statefulset/rabbitmq
```
