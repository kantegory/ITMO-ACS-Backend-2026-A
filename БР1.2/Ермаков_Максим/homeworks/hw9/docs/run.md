# Запуск и окружения

## Локальный Docker Compose

Откройте каталог `labs/lab4` в папке студента. Если `.env` ещё не создан, скопируйте `.env.example` и заполните значения для своей локальной установки. Для E2E используйте пароль администратора этого окружения.

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
curl -i http://127.0.0.1:8200/health
```

Compose публикует Gateway на `127.0.0.1:8200`. Пять внутренних сервисов доступны в сети Compose. Значения `DB_PASSWORD`, `RABBITMQ_PASSWORD`, `JWT_SECRET_KEY`, `JWT_REFRESH_SECRET_KEY` и `ADMIN_PASSWORD` хранятся в локальном `.env`. Его следует исключить из Git.

## Учебный сервер

Публичный адрес — `https://31-76-75-202.sslip.io`. Приложение развёрнуто в K3s в пространстве имён `lab7`. Доступ снаружи идёт через Traefik. Манифесты находятся в `labs/lab7/k8s`.

```bash
curl -i https://31-76-75-202.sslip.io/health
kubectl -n lab7 get deploy,pods,svc
```

Первую команду можно выполнить с ноутбука, вторую — на сервере. Реестр образов GHCR и выкладка Deployment описаны в ДЗ8. Сервисные URL и параметры БД и RabbitMQ заданы через ConfigMap и Secret. Grafana и Prometheus работают внутри кластера. Инструкция по туннелю для Grafana находится в `labs/lab7/README.md`.

Swagger UI и эта документация собираются MkDocs отдельно. При выборе Cloud запросы из Swagger идут на действующий Gateway по HTTPS.
