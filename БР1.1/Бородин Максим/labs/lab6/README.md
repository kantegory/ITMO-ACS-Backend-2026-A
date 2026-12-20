# ЛР6 — Мониторинг микросервисов
**Бородин Максим, БР1.1**

Для мониторинга взял пять сервисов бронирования из [ЛР2](../lab2). Файл [docker-compose.yaml](docker-compose.yaml) дополняет их конфигурацию. Grafana при запуске подключает оба источника данных и загружает [дашборд](grafana/dashboards/booking.json).

## Запуск на ВМ

На ВМ из [ЛР4](../lab4) запускаю стек из папки `lab2`.

```bash
export COMPOSE_FILE=docker-compose.yaml:../lab4/docker-compose.yaml:../lab6/docker-compose.yaml
export COMPOSE_PROJECT_NAME=booking
export COMPOSE_ENV_FILES=/opt/restaurant-booking/.env
docker compose up -d --build
docker compose ps
```

В файл окружения перед первым запуском Grafana добавляю `GRAFANA_PASSWORD`. Интерфейсы доступны только на самой ВМ. С локальной машины пробрасываю порты по SSH.

```bash
ssh -N -L 3000:127.0.0.1:3000 -L 8025:127.0.0.1:8025 -L 9090:127.0.0.1:9090 user@host
```

На Docker Desktop для локальной проверки использую другую конфигурацию из той же папки.

```bash
export COMPOSE_FILE=docker-compose.yaml:../lab6/docker-compose.yaml:../lab6/docker-compose.desktop.yaml
docker compose up -d --build
```

В этом режиме Alloy читает только текущий проект, а сеть и диск node_exporter относятся к контейнеру. Полные метрики ВМ собираются в Linux с `network_mode: host`, `pid: host` и корневой файловой системой, смонтированной в `/host` для чтения. Экспортёр слушает порт 9100 на адресе моста Docker.

## Дашборд

[Grafana](http://127.0.0.1:3000/d/booking) — пользователь `admin`, локальный пароль по умолчанию `lab6`. Период обновления — 15 секунд. Фильтры вверху позволяют выбрать сервис и контейнер.

```text
node_exporter, /metrics пяти сервисов → Prometheus → Grafana
                                      ↳ Alertmanager → MailHog
Docker → Alloy → Loki → Grafana
```

| Панели | Что считаю |
|---|---|
| CPU, RAM и диск | Доля времени вне `idle`, разность `MemTotal` и `MemAvailable`, разность `size` и `free` для `/` |
| Сеть и дисковый ввод-вывод | `rate` от счётчиков приёма и передачи в бит/с, чтения и записи в байт/с |
| Доступность | `up` для сбора метрик и `up * app_health` для проверки зависимостей. Красный цвет означает сбой |
| HTTP | Сумма `rate(app_http_requests_total)` по сервису, p95 из гистограммы длительности и доля ответов 5xx |
| Логи и ошибки | `{container=~".+"}` и тот же запрос с фильтром `\|~ "(?i)error\|panic\|fatal"` |

[Prometheus](prometheus/prometheus.yml) опрашивает сервисы раз в 15 секунд и хранит метрики 15 дней. [Alloy](config.alloy) через Docker API обнаруживает контейнеры, берёт имя без начального слеша для метки `container` и имя сервиса Compose для `service`. На ВМ в выборку попадают и контейнеры вне Compose. Для чтения логов нужен доступ к сокету Docker. [Loki](loki.yml) хранит логи на локальном томе 7 дней.

## Проверка доступности

[Общий модуль Go](../lab2/shared/observability) добавляет три маршрута. `GET /live` проверяет процесс. `GET /health` возвращает 200 или 503 и даёт на проверку зависимостей 2 секунды. `GET /metrics` отдаёт метрики Prometheus даже при отказе зависимости. Служебные запросы не входят в статистику HTTP.

| Сервис | Порт | Что проверяет /health |
|---|---|---|
| api-gateway | 8080 | `/live` сервисов авторизации, ресторанов и бронирования |
| auth-service | 8081 | auth_db |
| restaurant-service | 8082 | restaurant_db |
| booking-service | 8083 | booking_db, restaurant-service и Kafka при включённой отправке событий |
| notification-service | 8084 | Подключение к Kafka |

```bash
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/restaurants
curl -fsSG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=app_health{job="booking"}'
docker compose exec -T -w /etc/prometheus prometheus promtool test rules health.test.yml
```

## Уведомления по почте

[Правило ServiceDown](prometheus/health.yml) срабатывает, когда в течение минуты `up` или `app_health` равен нулю. [Alertmanager](alertmanager/alertmanager.yml) группирует уведомления по сервису и отправляет письма через SMTP в [MailHog](http://127.0.0.1:8025). Так можно проверить письма локально и независимо от Grafana.

```bash
docker compose stop notification-service
# Через 1–2 минуты должно появиться письмо notification-service firing
docker compose start notification-service
# После восстановления — notification-service resolved
```

### Результат проверки

На Docker Desktop Prometheus увидел все 6 целей, включая node_exporter, а Loki получил записи от 14 контейнеров проекта. Во время нагрузочного теста остановил `notification-service`. В Grafana его статус сменился на красный, а `up` упал до 0. Остальные четыре сервиса продолжили отвечать.

![Дашборд при остановке notification-service](grafana.png)

В MailHog пришло письмо `firing`. Сразу после него запустил контейнер, получил `resolved` и проверил, что у всех пяти сервисов `app_health` снова равен 1.

![Уведомления о сбое и восстановлении в MailHog](mailhog.png)

## Sentry

В проекте Go на sentry.io копирую DSN в `SENTRY_DSN` в файл окружения вне репозитория. Указываю `SENTRY_ENVIRONMENT` и `SENTRY_RELEASE`. Если DSN пустой, отправка выключена.

```bash
SENTRY_TEST=true docker compose up -d --no-deps api-gateway
docker compose logs api-gateway | grep 'Sentry test'
docker compose up -d --no-deps api-gateway
```

При первом старте SDK создаёт тестовое событие. Его можно найти в Issues по ID из лога. Для ошибок HTTP 5xx, паник и ошибок обработки событий Kafka используются фиксированные сообщения. Фильтр оставляет метку сервиса, окружение, релиз и очищенный стек без исходного кода и абсолютных путей. Запросы и содержимое событий Kafka не отправляются.

События SDK проверяю локально с временным HTTP-приёмником.

```bash
go test -v ./shared/observability
```

Тест получил три события для запуска с `SENTRY_TEST=true`, HTTP 500 и ошибки Kafka. Произвольное исключение и данные запроса в события не попали. Отправку в облачный проект без DSN не проверял.
