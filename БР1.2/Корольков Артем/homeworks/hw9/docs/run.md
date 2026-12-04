# Запуск и мониторинг

## Локальный запуск

На Ubuntu-ВМ из ЛР5 с Docker Compose перейди в `labs/lab3`. Используй подготовленный `app.env`. В нём заданы ключи `JWT_SECRET` и `SERVICE_KEY`, адреса сервисов, настройки RabbitMQ и `RABBITMQ_URL`. При отсутствии `DATABASE_URL` приложение использует SQLite.

```bash
sudo env APP_ENV_FILE=/etc/restaurant-lab4/app.env docker compose up -d --build --wait
curl -i http://127.0.0.1:3010/health
```

Swagger доступен на `http://127.0.0.1:3010/api-docs/` внутри ВМ. Окружение Postman `local` подходит, когда этот порт доступен с компьютера, где запущен Postman.

## Облачное развёртывание

В ЛР7 приложение развёрнуто в K3s на одной ВМ. nginx принимает HTTP, а API Gateway передаёт запросы трём сервисам. Пароли и строки подключения к PostgreSQL передаются через Kubernetes Secret.

В ДЗ8 GitHub Actions собирает образы, публикует их в GHCR и обновляет Deployment в K3s после изменения кода в `lab7`.

- [Swagger облачного стенда](http://31.77.174.56/api-docs/)
- [Проверка доступности API](http://31.77.174.56/health)

## Мониторинг

В ЛР6 Grafana использовалась для просмотра метрик и состояния сервисов. Логи контейнеров доступны через Loki. В K3s состояние и логи сервиса можно проверить из SSH:

```bash
k3s kubectl -n restaurant get pods
k3s kubectl -n restaurant logs deployment/reservation-service --tail=30
```