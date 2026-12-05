# Наблюдаемость и эксплуатация

`labs/lab7/monitoring/stack.yaml` устанавливает Prometheus, Grafana, Loki, Alloy, blackbox exporter, kube-state-metrics и node-exporter. Доступ к Grafana выполняется через `kubectl -n monitoring port-forward svc/grafana 3000:3000`. Пользователь admin; пароль хранится в Secret monitoring-secrets, ключ admin-password. Не публиковать пароль в отчёте.

Дашборд Restaurant cloud and autoscaling содержит CPU, RAM, свободное место и сеть ВМ; `/health` шести сервисов; RPS и p95 Gateway; CPU и память подов; текущие и желаемые реплики HPA; CPU throttling; логи namespace restaurant. Alloy читает pod logs через Kubernetes API. Prometheus собирает cAdvisor через API server, а метрики запросов — с `/metrics` Ktor/Micrometer.

Проверять доступность target на странице Prometheus /targets. HTTP-счётчики появляются после запросов. CPU HPA требует работающего metrics-server и requests.cpu у каждого контейнера. `kubectl describe hpa -n restaurant` объясняет отсутствие масштабирования; `<unknown>` не считается успешным результатом.

## Сбой и восстановление

1. Проверить `kubectl get pods,pvc,hpa -n restaurant`, describe проблемного пода и events.
2. Сопоставить время HTTP-ошибок, healthcheck, OOM/restarts, CPU throttling и логи по X-Request-Id.
3. При проблеме rollout проверить `helm history` и выполнить откат к рабочей ревизии.
4. Проверить disk free на ВМ. История Prometheus/Loki ограничена четырьмя днями, но свободное место всё равно нужно контролировать.

Резервные копии: `bash labs/lab7/scripts/backup.sh /protected/backup/YYYY-MM-DD`; затем зашифровать и перенести вне ВМ. Пример восстановления одной БД в тестовом namespace:

```bash
kubectl -n restaurant-test exec -i auth-db-0 -- \
  sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < auth.dump
```

Проверка восстановления включает регистрацию/вход и чтение сохранённого бронирования. Без такой проверки RPO/RTO остаются плановыми. Удаление Helm release не предназначено для очистки PVC; перед удалением данных сохранить backup.
