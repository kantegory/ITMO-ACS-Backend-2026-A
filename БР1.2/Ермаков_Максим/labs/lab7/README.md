# ЛР7. Развёртывание приложения бронирования в Kubernetes

Стенд работает на выделенной Ubuntu-ВМ `31.76.75.202` (`ssh it-garage`). Публичный вход — `https://31-76-75-202.sslip.io`. Проверка шлюза — `/health`, список ресторанов — `/api/v1/restaurants`. Полный API расположен под `/api/v1`.

В этой папке находятся манифесты ЛР7. Исходники и Dockerfile берутся из соседней [ЛР4](../lab4/). Код приложения сохранён, а обновлённые версии зависимостей лежат в `dependencies/`. Один собранный образ содержит все шесть точек входа. У каждого `Deployment` своя команда запуска из `k8s/apps.yaml`.

## Что где работает

| Компонент | Назначение |
| --- | --- |
| K3s `v1.35.10+k3s1` | Одноузловой Kubernetes с containerd, CoreDNS, Metrics Server и `local-path`. |
| Traefik | Принимает трафик на 80/443, перенаправляет HTTP на HTTPS. Выпускает и хранит сертификат Let’s Encrypt на отдельном PVC. |
| CloudNativePG `1.30.2` | Ведёт основной и резервный PostgreSQL 16.16. Каждый под имеет отдельный PVC. Все сервисы пишут в свою базу через общий внутренний адрес `postgres-rw:5432`. |
| RabbitMQ `4.2.9` | Принимает события от `review-service`, очередь читает `catalog-service`. AMQP доступен внутри кластера, данные брокера на PVC. |
| Prometheus, Blackbox, Grafana | Шесть HTTP-проверок `/health` с интервалом 15 секунд и закрытый дашборд. |

Фактические ресурсы ВМ — 2 vCPU и около 4 ГиБ RAM. В ДЗ7 оценка была 4 vCPU и 8 ГиБ. Стенд прошёл функциональные проверки, запас для нагрузочных тестов предстоит измерить отдельно в ЛР8. Оба PostgreSQL работают на одной ВМ, поэтому переключение защищает от отказа отдельного экземпляра. На случай потери ВМ нужны копии данных вне узла.

## Сборка и запуск

Установить K3s с включённым шифрованием `Secret` и файлом kubeconfig с правами `0600`. На текущем сервере K3s установлен, Kubernetes API закрыт снаружи брандмауэром. Порты 80/443 нужны Traefik, 22 — SSH. Для нового сервера заменить хост в `k8s/ingress.yaml` на DNS-имя, которое указывает на его публичный адрес.

Скопировать `k8s/` и `scripts/` в `/opt/lab7/` на ВМ. Из ЛР4 передать `package*.json`, `tsconfig.json`, `src/`, `docker/Dockerfile.gateway` и `scripts/smoke-test.mjs` в `/opt/lab7/source/`, затем заменить два файла `package*.json` файлами из `dependencies/`. Для сборки понадобится Podman. Контейнеры запускает Kubernetes через containerd.

```bash
cd /opt/lab7/source
podman build --network=host --format docker -f docker/Dockerfile.gateway -t localhost/restaurant-booking:lab7-v2 .
podman save --format docker-archive localhost/restaurant-booking:lab7-v2 | k3s ctr images import -
```

Версию оператора CloudNativePG установить по [официальной инструкции](https://cloudnative-pg.io/docs/current/installation_upgrade/). На этом стенде использован манифест `cnpg-1.30.2.yaml` из `release-1.30`. Для команды переключения нужен плагин `kubectl-cnpg` той же версии.

```bash
cd /opt/lab7
kubectl apply -f k8s/namespace.yaml
python3 scripts/create-secrets.py
kubectl apply -f k8s/config.yaml -f k8s/postgres.yaml -f k8s/rabbitmq.yaml
kubectl -n lab7 wait --for=condition=Ready cluster/postgres --timeout=250s
kubectl -n lab7 wait --for=jsonpath='{.status.applied}'=true databases --all --timeout=150s
kubectl -n lab7 rollout status statefulset/rabbitmq
kubectl apply -f k8s/traefik.yaml -f k8s/apps.yaml -f k8s/ingress.yaml -f k8s/monitoring.yaml
kubectl -n lab7 rollout status deployment --timeout=240s
```

`create-secrets.py` создаёт случайные значения для RabbitMQ, identity и Grafana. При повторном запуске он сохраняет существующие секреты. CloudNativePG сам создаёт `postgres-app`. Секреты остаются в кластере и не нужны для копирования манифестов.

## Проверки

С MacBook:

```bash
curl -i https://31-76-75-202.sslip.io/health
curl -i https://31-76-75-202.sslip.io/api/v1/restaurants
```

На сервере:

```bash
kubectl -n lab7 get deploy,pod,svc,ingress,pvc
kubectl -n lab7 get cluster,databases
kubectl top node
kubectl -n lab7 exec deploy/identity-service -- env GATEWAY_URL=https://31-76-75-202.sslip.io/api/v1 node scripts/smoke-test.mjs
kubectl -n lab7 logs deploy/catalog-service --tail=10
kubectl -n lab7 exec rabbitmq-0 -- rabbitmqctl list_queues name consumers messages_ready messages_unacknowledged
```

Сквозной сценарий создаёт тестовые записи. Он использует пароль администратора из окружения pod `identity-service` и выводит только шаги, HTTP-статусы и итоговый рейтинг. Лог `catalog-service` с ID ресторана подтверждает, что обновление пришло через RabbitMQ.

`bash scripts/check-recovery.sh menu` заменяет под меню. `bash scripts/check-recovery.sh postgres` выполняет контролируемое переключение PostgreSQL на резервный под и проверяет новый endpoint. Эти команды рассчитаны на учебный стенд, где допустим краткий перерыв. PostgreSQL реплицируется асинхронно.

## Мониторинг и копии

Для Grafana на MacBook открыть туннель отдельной командой:

```bash
ssh -t -o ExitOnForwardFailure=yes -L 127.0.0.1:13700:127.0.0.1:13700 it-garage 'kubectl -n lab7 port-forward --address 127.0.0.1 svc/grafana 13700:3000'
```

Чтобы закрыть туннель, нажми `Ctrl+C` в этой вкладке SSH.

Пока туннель открыт, дашборд доступен по `http://127.0.0.1:13700/d/lab7-k3s`. Вход — `admin`. Пароль можно получить из `grafana-auth` в приватном терминале, вне съёмки:

```bash
ssh it-garage "kubectl -n lab7 get secret grafana-auth -o jsonpath='{.data.admin-password}' | base64 -d; echo"
```

`scripts/backup.sh` запускается на MacBook, передаёт дампы через SSH и шифрует их локально. Ключ и копии хранить отдельно от репозитория. При проверке `scripts/check-restore.sh` восстанавливает дамп каталога во временную базу и сравнивает число ресторанов с исходной. Перед проверкой между выгрузкой и восстановлением не добавлять новые рестораны.

```bash
umask 077
openssl rand -hex 32 > /path/outside/repo/lab7-backup.key
bash scripts/backup.sh it-garage /path/outside/repo/lab7-copy /path/outside/repo/lab7-backup.key
bash scripts/check-restore.sh it-garage /path/outside/repo/lab7-copy/catalog_db.dump.enc /path/outside/repo/lab7-backup.key
```

При следующей копии использовать ранее сохранённый ключ и новый каталог. На стенде проверено шифрование, выгрузка и восстановление отдельной искусственной записи через `bash scripts/check-backup-fixture.sh`. Данные приложения в этой проверке не покидали ВМ. Готовые команды выше предназначены для согласованного внешнего копирования. Автоматический график остаётся следующим шагом.

При переходе на `lab7-v2` в отдельной копии обновлены Express до `4.22.3` и bcrypt до `6.0.0`. После пересборки старшие предупреждения npm исчезли. В дереве TypeORM остаются три предупреждения средней важности, для их полного устранения npm предлагает сменить мажорную версию TypeORM. Для текущей ЛР сохранена совместимость исходного приложения.
