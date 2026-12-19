# Куда смотреть, чтобы показать кластер

Коротко: всё делается командами `kubectl` на сервере.

## 1. Что вообще работает в кластере

```bash
# все поды (контейнеры) с состоянием и нодами
kubectl -n restaurant get pods -o wide

# только имена и состояние
kubectl -n restaurant get pods
```

Хороший результат: у каждого пода `Running` и `READY 1/1`.
Под с `Completed` — это разовое задание (бэкап), он так и должен выглядеть.

Список всего, что есть в namespace:

```bash
kubectl -n restaurant get all
kubectl -n restaurant get deploy,svc,pvc,hpa,cronjob
```

## 2. Кто кем управляет

```bash
kubectl -n restaurant get deployments -o wide
kubectl -n restaurant get replicasets
kubectl -n restaurant describe deploy gateway
```

Deployment — «сколько подов должно быть», ReplicaSet — «кто их сейчас держит»,
Pod — «сам процесс».

## 3. Бэкапы БД

```bash
# расписание и последний запуск
kubectl -n restaurant get cronjob postgres-backup
kubectl -n restaurant get jobs

# что делал последний бэкап
kubectl -n restaurant logs job/$(kubectl -n restaurant get jobs \
  -l app=postgres-backup --sort-by=.metadata.creationTimestamp \
  -o jsonpath='{.items[-1].metadata.name}')

# запустить бэкап прямо сейчас, не дожидаясь ночи
kubectl -n restaurant create job --from=cronjob/postgres-backup backup-manual
kubectl -n restaurant logs -f job/backup-manual

# посмотреть файлы дампов
kubectl -n restaurant run backup-viewer --rm -it --image=postgres:16-alpine \
  --overrides='{"spec":{"volumes":[{"name":"b","persistentVolumeClaim":{"claimName":"backup-data"}}],"containers":[{"name":"v","image":"postgres:16-alpine","stdin":true,"tty":true,"command":["sh"],"volumeMounts":[{"name":"b","mountPath":"/backup"}]}]}}' \
  -- sh -c 'ls -lh /backup'
```

Как это работает по шагам:

1. CronJob `postgres-backup` по расписанию `0 23 * * *` (23:00 UTC = 02:00 МСК)
   создаёт Job, а тот — под с `postgres:16-alpine`.
2. Под по очереди делает `pg_dump` для 4 баз (auth, restaurant, reservation,
   review) и сжимает каждый дамп через `gzip` в `/backup/<db>_<дата>.sql.gz`.
3. `/backup` — это PVC `backup-data`, данные лежат на диске сервера и не
   пропадают при перезапуске пода.
4. Дампы старше 7 дней удаляются (`find /backup -mtime +7 -delete`).
5. Восстановление: `zcat файл.sql.gz | psql -h <база> -U <юзер> -d <db>`.

## 4. Сколько экземпляров

По умолчанию у каждого сервиса **1 под** (`replicas: 1`). HPA
(`06-hpa.yaml`) может поднять до **3** при загрузке CPU выше 70%:

```bash
kubectl -n restaurant get hpa
```

Если в колонке `REPLICAS` стоит `1`, значит нагрузки нет и хватает одного.
Это нормально: в учебном стенде нет трафика, ради которого стоило бы держать
больше.

## 5. Полезное для отчёта

```bash
kubectl -n restaurant get pods -o wide
kubectl -n restaurant get svc
kubectl -n restaurant get pvc
kubectl -n restaurant get hpa
kubectl -n restaurant get cronjob,jobs
kubectl -n restaurant describe pod <имя-пода>
kubectl -n restaurant logs <имя-пода> --tail=50
```
