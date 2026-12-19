# Monitoring stack — ЛР6

## Цель и текущий статус

Стек в `project/docker-compose.yaml` включает Prometheus, Grafana, Loki, Promtail, Node Exporter и cAdvisor. Он предназначен для демонстрации ресурсов ВМ, состояния микросервисов и логов контейнеров.

Компоненты уже запускались на учебной ВМ, но наличие запущенных контейнеров не доказывает, что каждый пункт ЛР6 полностью работает. Перед сдачей проверьте Prometheus targets, реальные панели Grafana, сбор логов и корректность healthcheck. Этот README не является утверждением об успешной проверке этих пунктов.

Дополнительные email alerts и Sentry не входят в текущий объём выполнения.

## Состав

- **Prometheus** — сбор и хранение метрик; конфигурация в `prometheus.yml`.
- **Node Exporter** — метрики ОС ВМ.
- **cAdvisor** — метрики Docker-контейнеров.
- **Grafana** — визуализация; источники данных provisioned из `grafana/provisioning/datasources/datasources.yml`.
- **Loki** — хранение/запрос логов.
- **Promtail** — чтение логов Docker и отправка их в Loki; конфигурация `promtail-config.yml`.

Сервисы входят в Compose-сеть `internal`. Grafana, Prometheus, Loki, Node Exporter и cAdvisor опубликованы на `127.0.0.1` ВМ и напрямую снаружи не доступны.

## Запуск

```bash
cd /opt/myproject/project
docker compose config
docker compose up -d
docker compose ps
```

При проблемах:

```bash
docker compose logs --tail=100 prometheus grafana loki promtail node-exporter cadvisor
```

## Проверка ресурсов ВМ

Откройте на самой ВМ:

- Prometheus targets: `http://127.0.0.1:9090/targets`
- Prometheus query: `http://127.0.0.1:9090/graph`
- Grafana: `http://127.0.0.1:3000`

С компьютера можно подключиться к Grafana через SSH-туннель:

```powershell
ssh -L 3000:127.0.0.1:3000 -p 22 allah@192.168.31.250
```

Затем открыть `http://localhost:3000`. Учётные данные зависят от `.env`; секреты не фиксируйте в Git и не включайте в отчёт.

Проверьте, что Prometheus target `node-exporter` имеет статус `UP`, и запросы возвращают данные:

```promql
node_cpu_seconds_total
node_memory_MemAvailable_bytes
node_filesystem_avail_bytes
node_network_receive_bytes_total
```

Для дашборда используйте панели CPU, RAM, свободного места на диске и сетевого трафика. Сам факт наличия datasource не создаёт dashboard: проверьте, что дашборд и панели действительно созданы и отображают значения.

## Проверка health сервисов — важная оговорка

Текущий `monitoring/prometheus.yml` называет job `docker-containers`, но targets приложений вида `gateway:8000`, `restaurant-service:8002` и т. п. сами по себе не являются корректной проверкой health. Prometheus по умолчанию запрашивает `/metrics`, а просмотренные сервисы реализуют `/health`, не `/metrics`.

Поэтому:

- `up` для этих targets будет означать только, что endpoint scrape ответил в формате Prometheus, а не полноценный application health;
- `/health` у сервиса возвращает статус приложения, но текущий Prometheus scrape его не использует;
- состояние контейнера Docker и HTTP health приложения — разные проверки.

Перед сдачей откройте `/targets`: если сервисы показываются `DOWN` с ошибкой scrape, не представляйте эту панель как рабочий healthcheck. Для корректной интеграции нужно выбрать и реализовать один вариант: добавить Prometheus `/metrics` в приложения и скрейпить этот endpoint либо настроить отдельный blackbox probe на `/health`. Это изменение затрагивает микросервисный backend и должно быть отдельно согласовано.

Проверить существующие health endpoints вручную можно с ВМ:

```bash
curl -i http://127.0.0.1:8010/health
curl -i http://127.0.0.1:8001/health
curl -i http://127.0.0.1:8002/health
curl -i http://127.0.0.1:8003/health
curl -i http://127.0.0.1:8004/health
```

Порты отдельных сервисов на хосте задаются `.env` и по умолчанию могут отличаться от внутренних портов контейнеров. Сверяйте вывод `docker compose ps` и фактические переменные, не публикуя `.env`.

## Проверка логов

В Grafana Explore выберите Loki и запросите:

```logql
{container=~".+"}
```

Проверьте, что появляются логи нескольких контейнеров и доступны labels `container`/`service`. Если логов нет, проверьте Promtail, его Docker socket и конфигурацию:

```bash
docker compose logs --tail=100 promtail loki
```

## Healthcheck сервисов в Prometheus

Для мониторинга HTTP endpoint `/health` используется Blackbox Exporter. Prometheus опрашивает `blackbox-exporter:9115/probe`, а exporter из общей Docker-сети проверяет `/health` пяти микросервисов.

В Grafana для health-панели используйте:

```promql
probe_success{job="service-health"}
```

Значение `1` означает HTTP 200 от `/health`, значение `0` — недоступность сервиса или другой HTTP-статус. В легенде панели можно использовать `{{instance}}`.

Проверка после перезапуска Compose:

```bash
docker compose ps blackbox-exporter prometheus
curl -sG http://127.0.0.1:9090/api/v1/query --data-urlencode 'query=probe_success{job="service-health"}'
```

Для демонстрации отказа можно остановить один микросервис, подождать 15–30 секунд и убедиться, что его `probe_success` стал `0`; после запуска значение должно вернуться к `1`.

## Healthcheck shell script приложения

Скрипт `scripts/healthcheck.sh` — отдельная проверка HTTP-сервисов, не Grafana dashboard. В текущей версии он проверяет `/` и использует фиксированные URL `localhost:8001`–`8004`. Это не совпадает автоматически с Compose: опубликованные host-порты берутся из `AUTH_USER_HOST_PORT`, `RESTAURANT_HOST_PORT`, `RESERVATION_HOST_PORT`, `REVIEW_HOST_PORT` в `.env`; внутренние порты контейнеров — 8001–8004. HTTP 404 на `/` также считается успехом, потому что скрипт вызывает curl без `-f`.

Поэтому результат `Restaurant Service FAILED` при работающем контейнере ещё не доказывает падение приложения: возможны неверный host-порт, задержка старта либо ошибка зависимости. Убедитесь, что скрипт исполняемый и сверяйте его URL с фактическими mappings:

```bash
ls -l scripts/healthcheck.sh
./scripts/healthcheck.sh
```

Если сервис проверки упал, сначала проверьте mappings, логи и health endpoint:

```bash
docker compose ps
docker compose logs --tail=100 restaurant-service
docker compose port restaurant-service 8002
curl -i http://127.0.0.1:8012/health
```

В `curl` используйте host-порт, который вернул Compose или задан в `.env`, а не обязательно `8012`. Сравните его с URL, который использует `healthcheck.sh`. Сервис может стартовать дольше остальных, падать при соединении с БД/RabbitMQ либо слушать другой внутренний порт. Не меняйте backend-код, пока причина не подтверждена логами.

## Что приложить к отчёту

1. Схему Prometheus, exporters, Grafana, Loki и Promtail.
2. Скриншот Prometheus `/targets` со статусами.
3. Экспортированный JSON дашборда с CPU, RAM, disk и network.
4. Демонстрацию healthchecks всех микросервисов и пояснение используемого механизма.
5. Grafana Explore с логами нескольких контейнеров.
6. Команды проверки и результаты на ВМ.

Не заявляйте, что метрики сервисов или dashboard работают, пока это не подтверждено фактическими данными.
