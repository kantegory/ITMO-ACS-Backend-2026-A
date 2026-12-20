# Развёртывание и мониторинг

## Стенд в Yandex Cloud

Конфигурация ЛР7 лежит в `labs/lab7`. Подготовка облачных ресурсов оплачивается отдельно. Перед запуском проверьте выбранный каталог, контекст Kubernetes и план Terraform.

1. Подготовьте сеть и права доступа из `infra/base`, затем ресурсы `infra/cluster`. Второй набор читает состояние первого. В него входят Managed Kubernetes, PostgreSQL, Kafka и реестр образов.
2. Настройте доступ к кластеру, Ingress Traefik и секреты сервисов по инструкции ЛР7. Скрипт `configure.sh` создаёт пространство имён `booking`, конфигурацию подключений и секреты из `TF_VAR_passwords` и `JWT_SECRET`. Проверьте, что в реестре опубликованы образы одного коммита, а сервисы используют разные базы и учётные записи. Топик `bookings` в облаке создаётся заранее.
3. Передайте `REGISTRY` из вывода Terraform и `TAG` с идентификатором коммита. В каталоге `labs/lab7` проверьте конфигурацию и запустите скрипт развёртывания.

```bash
kubectl config current-context
bash deploy.sh --render
bash deploy.sh
kubectl -n booking get jobs,pods,svc,ingress
kubectl -n booking rollout status deployment/api-gateway
```

Снаружи проверьте `GET /restaurants` и `/api-docs/` на адресе Ingress. Выберите окружение `cloud` и запустите [E2E в Postman](api.md) на тестовых данных. Для доступа к техническим маршрутам можно открыть локальный порт к шлюзу.

```bash
kubectl -n booking port-forward svc/api-gateway 8080:8080
```

## Что проверять после запуска

| Маршрут | Проверка |
|---|---|
| `GET /live` | Процесс отвечает по HTTP |
| `GET /health` | `200` при доступных зависимостях или `503` при сбое. Общий тайм-аут 2 секунды |
| `GET /metrics` | Метрики Prometheus, в том числе `app_health` |

Шлюз проверяет `/live` у сервисов авторизации, ресторанов и бронирований. Успешный ответ шлюза не гарантирует доступность всех баз. Проверяйте также `/health` каждого сервиса. Сервисы авторизации и ресторанов опрашивают свои базы. Бронирования проверяют PostgreSQL, сервис ресторанов и настроенный брокер, а уведомления — Kafka.

## Локальная Grafana

Для Linux из `labs/lab2` запустите конфигурацию мониторинга ЛР6 вместе с приложением. Для Docker Desktop используйте дополнительный файл `../lab6/docker-compose.desktop.yaml` по инструкции ЛР6.

```bash
docker compose -f docker-compose.yaml -f ../lab6/docker-compose.yaml up -d
```

В [Grafana](http://127.0.0.1:3000) откройте дашборд «Бронирование столиков». Сначала проверьте доступность сервисов, CPU и память. Затем сопоставьте время всплесков задержки с логами в Loki. Через Prometheus можно проверить p95 шлюза за пять минут по маршрутам.

```promql
histogram_quantile(0.95,
  sum by (le, route) (
    rate(app_http_request_duration_seconds_bucket{service="api-gateway"}[5m])
  )
)
```

Если после бронирования нет уведомления, проверьте `booking_id` в логах `booking-service` и `notification-service`. Отдельно проверьте состояние брокера и метрику `app_kafka_events_total`.
