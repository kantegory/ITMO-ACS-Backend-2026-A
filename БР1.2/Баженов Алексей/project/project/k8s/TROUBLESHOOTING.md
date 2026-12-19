# Диагностика

Команды выполняются на сервере. Сначала — картина целиком, потом — по одному
проблемному поду.

## 1. Что случилось с сервисом

```bash
# почему под перезапускается / не готов (в конце — Events)
kubectl -n restaurant describe pod <имя-пода>

# логи текущего контейнера
kubectl -n restaurant logs <имя-пода> --tail=100

# логи предыдущего запуска (если контейнер уже упал)
kubectl -n restaurant logs <имя-пода> --previous --tail=100
```

## 2. Быстрый срез состояния

```bash
kubectl -n restaurant get pods
kubectl -n restaurant get events --sort-by=.lastTimestamp | tail -30
kubectl -n restaurant get deploy
kubectl -n restaurant get hpa
```

## 3. Частые статусы

| Статус | Что значит |
|---|---|
| `Running 0/1` | процесс живёт, но не проходит readinessProbe (`/health` не отвечает) |
| `CrashLoopBackOff` | процесс стартует и падает; смотреть `logs --previous` |
| `ImagePullBackOff` | образ не скачался (нет в registry / нет доступа) |
| `ContainerCreating` | долго тянется образ или не монтируется том |
| `Completed` | разовая задача (бэкап) отработала — это нормально |
| `Pending` | под некуда поставить: нет CPU/RAM или том занят |

## 4. Логи по сервису

```bash
kubectl -n restaurant logs deploy/gateway --tail=50
kubectl -n restaurant logs deploy/restaurant-service --tail=100
kubectl -n restaurant logs -l app=auth-user-service --tail=50
```

## 5. Проверить, что база и очередь доступны

```bash
kubectl -n restaurant exec deploy/rabbitmq -- rabbitmq-diagnostics ping
kubectl -n restaurant exec deploy/auth-db -- pg_isready
```

## 6. Перезапустить / откатить

```bash
kubectl -n restaurant rollout restart deploy/restaurant-service
kubectl -n restaurant rollout status deploy/restaurant-service
kubectl -n restaurant rollout undo deploy/restaurant-service
kubectl -n restaurant rollout history deploy/restaurant-service
```

## 7. Сколько раз и почему рестартовали

```bash
kubectl -n restaurant get pods -o custom-columns=\
NAME:.metadata.name,STATUS:.status.phase,RESTARTS:.status.containerStatuses[0].restartCount
```
