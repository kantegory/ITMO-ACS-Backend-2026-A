# ЛР6. Настройка системы мониторинга ресурсов

**Мохаджер Али Реза, K3440.** Стенд — Debian 13.4 в VirtualBox, 6 vCPU, 8 ГиБ RAM. Приложение — [CarpetShop из ЛР3](https://github.com/alirzw-mhjr/ITMO-ACS-Backend-2026-A/tree/339bff1cc2b1a9741f8eb1663d674766389be209/БР1.2/Мохаджер%20Али%20реза/labs/lab3/), развёрнутое [по ЛР5](https://github.com/kantegory/ITMO-ACS-Backend-2026-A/pull/338). На дашборде Grafana видны ресурсы ВМ, доступность пяти микросервисов и журналы Docker. Alertmanager сообщает об отказе и восстановлении, а локальная Sentry показывает место исключения в коде.

[Текст защиты](DEFENSE.md) · [Отчёт Word](ЛР6_Мохаджер_АлиРеза_БР1.2.docx) · [JSON дашборда](monitoring/grafana/provisioning/dashboards/carpetshop.json) · [Конфигурация Compose](monitoring/docker-compose.yml) · [Развёртывание Sentry](sentry/deploy/DEPLOY.md)

## Как проходят данные

```mermaid
flowchart LR
  K[k6] --> G[API Gateway] --> A[5 сервисов CarpetShop]
  A -->|метрики HTTP| P[Prometheus]
  N[Node Exporter] -->|ресурсы ВМ| P
  P --> F[Grafana]
  D[Журналы Docker] --> B[Grafana Alloy] --> L[Loki] --> F
  P -->|ServiceDown| M[Alertmanager] -->|SMTP| H[MailHog]
  A -->|исключения через SDK| S[Self-hosted Sentry]
```

Prometheus опрашивает семь целей раз в 15 секунд. Среди них сам Prometheus, Node Exporter и сервисы identity, catalog, cart, order, review на портах 3001–3005 соответственно. [Общий модуль метрик](carpetshop/metrics.patch) экспортирует счётчик запросов и гистограмму длительности. Хранение ограничено 15 днями и 2 ГБ.

[Alloy](monitoring/alloy/config.alloy) обнаруживает контейнеры через Docker API каждые 10 секунд. Он убирает начальный символ / из имени контейнера и переносит имя, сервис Compose, проект и поток вывода в метки `container`, `service`, `project`, `stream`. Общая метка — `job="docker"`. [Loki](monitoring/loki/loki-config.yml) хранит журналы 168 часов. Alloy выбран как поддерживаемый агент вместо Promtail. Доступ к сокету Docker предоставляйте только доверенному агенту.

## Запуск на учебной ВМ

После копирования lab6 в /root/lab6 для исходной ЛР3 (коммит 339bff1) в каталоге приложения выполните один раз `git apply /root/lab6/carpetshop/metrics.patch`. Если метрики уже подключены, пропустите этот шаг.

Команды выполняются от root. Нужны Docker Compose v2, Python 3, OpenSSL, curl и работающий systemd. Скопируйте содержимое lab6 в /root/lab6. В /opt/carpetshop должна быть версия lab3 с prom-client и /metrics. Если остались образы до ЛР6, сначала пересоберите сервисы приложения. При обновлении сохраните .env и данные PostgreSQL. Следующие команды рассчитаны на уже развёрнутую ЛР5.

```bash
cd /opt/carpetshop
docker compose ps
docker network inspect carpetshop_default >/dev/null
sh /root/lab6/verify-metrics.sh

cd /root/lab6
umask 077
if [ ! -e grafana.env ]; then
  printf 'GF_SECURITY_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > grafana.env
fi
cd monitoring
export DOCKER_BRIDGE_IP="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}')"
docker compose config -q
docker compose up -d
docker compose ps
docker compose exec -T prometheus promtool check config /etc/prometheus/prometheus.yml
```

При первом запуске Grafana использует логин `admin` и пароль из grafana.env. Если том Grafana уже существует, сохраните исходный пароль. Проверьте имена интерфейса enp0s3, дисков sda и sdb и точку монтирования /var/lib/docker. На другой ВМ замените соответствующие фильтры в JSON.

Порты интерфейсов привязаны к loopback Debian. Для доступа из Windows при пробросе SSH 2222 → 22 оставьте открытым окно PowerShell.

```powershell
ssh -N -p 2222 -L 3000:127.0.0.1:3000 -L 9090:127.0.0.1:9090 -L 8025:127.0.0.1:8025 -L 9093:127.0.0.1:9093 -L 9000:127.0.0.1:9000 root@127.0.0.1
```

| Интерфейс | Что проверить |
|---|---|
| [Grafana](http://127.0.0.1:3000/d/carpetshop-lr6/) | Папка CarpetShop, фильтры «Сервис» и «Контейнер», обновление каждые 15 с |
| [Prometheus](http://127.0.0.1:9090/targets) | Семь целей UP |
| [Alertmanager](http://127.0.0.1:9093/) | Активные уведомления |
| [MailHog](http://127.0.0.1:8025/) | Письма FIRING и RESOLVED |
| [Sentry](http://127.0.0.1:9000/) | После отдельной установки — Issues → Feed → carpetshop |

## Проверка метрик и журналов

После запуска дождитесь готовности Loki и двух циклов опроса Prometheus. Два запроса создают маркеры для проверочных скриптов.

```bash
cd /root/lab6/monitoring
curl -fsS http://127.0.0.1:9090/-/ready
curl -fsS http://127.0.0.1:3100/ready
curl -fsS 'http://127.0.0.1:8000/api/v1/carpets?test=lab6-log-test'
curl -fsS 'http://127.0.0.1:8000/api/v1/carpets?test=lab6-grafana-test'
sleep 15
python3 verify.py
python3 verify-logs.py
python3 verify-grafana.py
python3 ../test-dash.py
```

При первой проверке Loki нашёл 12 из 12 контейнеров. Позднее, после установки Sentry, у 31 из 32 работавших контейнеров были записи за сутки. Memcached за тот же период ничего не вывел. В этом случае verify-logs.py возвращает код 1. Сравните результат с `docker logs --since 24h <имя>`.

## Сценарии демонстрации

**Отказ и восстановление.** Команды ниже по очереди останавливают review-service на учебном стенде и запускают его снова. Выполняйте их из каталога приложения, по одной. При прерывании проверьте `docker compose start review-service`.

```bash
cd /opt/carpetshop
python3 /root/lab6/recovery.py
python3 /root/lab6/test-alert.py
```

Индикатор меняется с 5/5 на 4/5 и обратно. Метрика up проверяет доступность /metrics. Отдельный GET /health выполняет SELECT 1 и возвращает 503 при ошибке БД. [Правило ServiceDown](monitoring/prometheus/rules/health.yml) требует непрерывного up = 0 в течение минуты. [Alertmanager](monitoring/alertmanager/alertmanager.yml) ждёт 10 секунд перед первой отправкой и передаёт письма на mailhog:1025. Письма остаются в лабораторном SMTP-приёмнике. Сохранены [FIRING](evidence/FIRING.eml) и [RESOLVED](evidence/RESOLVED.eml).

**Нагрузка.** Запускайте в тестовой сети. Для сопоставления с Prometheus дождитесь следующего опроса.

```bash
cd /root/lab6/load-test
sh run.sh
sleep 30
python3 check-load.py
```

[Результат k6](evidence/load-test/result.txt) — 600 запросов за 60 секунд, 1200 успешных проверок, 0 ошибок, p95 = 8,76 мс. В Explore запрос `sum(rate(app_http_requests_total{job="catalog-service"}[30s]))` показывает около 10 запросов/с. На панели с окном 5 минут та же минутная нагрузка даёт примерно 2 запроса/с. В Loki фильтр `{service="api-gateway"} |= "lab6-k6"` вернул 600 строк.

**Исключения.** [Инструкция Sentry](sentry/deploy/DEPLOY.md) описывает отдельный профиль errors-only. [Override приложения](carpetshop/docker-compose.override.yml) подключает SDK к пяти сервисам. DSN хранится только на ВМ. Пять проверок SDK дали CARPETSHOP-1…5. Для воспроизведения CARPETSHOP-6 на изолированном стенде запустите `bash /root/lab6/test-sentry-api.sh`. Скрипт временно меняет контроллер внутри контейнера и дважды перезапускает каталог. [Протокол](evidence/test-sentry-api.txt) фиксирует HTTP 200 → 500 → 200 и контрольную сумму восстановленного файла. Проверьте в Feed стек CarpetsController.list. При нехватке ресурсов потребители Kafka могут остановиться, даже если интерфейс Sentry отвечает. Перед показом проверьте docker compose ps -a в /opt/sentry-26.12.2 и появление свежего события.

## Запросы 14 панелей

Ниже приведены выражения из сохранённого JSON. Переменные $job и $container подставляет Grafana.

### 1. CPU · 6 ядер

~~~promql
100 * (1 - avg(rate(node_cpu_seconds_total{job="node",mode="idle"}[2m])))
~~~

### 2. Оперативная память

~~~promql
100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)
~~~

### 3. Системный диск · /

~~~promql
100 * (1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})
~~~

### 4. Диск Docker · /var/lib/docker

~~~promql
100 * (1 - node_filesystem_avail_bytes{mountpoint="/var/lib/docker"} / node_filesystem_size_bytes{mountpoint="/var/lib/docker"})
~~~

### 5. Использование CPU и RAM

~~~promql
100 * (1 - avg(rate(node_cpu_seconds_total{job="node",mode="idle"}[2m])))

100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)
~~~

### 6. Сеть · enp0s3

~~~promql
8 * rate(node_network_receive_bytes_total{device="enp0s3"}[2m])

8 * rate(node_network_transmit_bytes_total{device="enp0s3"}[2m])
~~~

### 7. Дисковый ввод-вывод · sda + sdb

~~~promql
sum(rate(node_disk_read_bytes_total{device=~"sda|sdb"}[2m]))

sum(rate(node_disk_written_bytes_total{device=~"sda|sdb"}[2m]))
~~~

### 8. Доступно · все сервисы

~~~promql
sum(up{job=~".+-service"}) or vector(0)
~~~

### 9. Состояние /metrics · последнее изменение за 6 ч

~~~promql
up{job=~".+-service",job=~"$job"}

1000 * max_over_time((timestamp(up{job=~".+-service",job=~"$job"}) and (changes(up{job=~".+-service",job=~"$job"}[35s]) > 0))[6h:15s]) or (up{job=~".+-service",job=~"$job"} * 0)
~~~

### 10. Запросы в секунду · 5 мин

~~~promql
sum by (job) (rate(app_http_requests_total{job=~".+-service",job=~"$job"}[5m]))
~~~

### 11. Доля ответов 5xx · 5 мин

~~~promql
100 * (sum by (job) (rate(app_http_requests_total{job=~".+-service",job=~"$job",status=~"5.."}[5m])) or 0 * sum by (job) (rate(app_http_requests_total{job=~".+-service",job=~"$job"}[5m]))) / clamp_min(sum by (job) (rate(app_http_requests_total{job=~".+-service",job=~"$job"}[5m])), 1e-9)
~~~

### 12. Время ответа p95 · 5 мин

~~~promql
histogram_quantile(0.95, sum by (le, job) (rate(app_http_request_duration_seconds_bucket{job=~".+-service",job=~"$job"}[5m])))
~~~

### 13. Журнал событий

~~~logql
{container=~"$container"} | line_format "{{.container}}  {{ __line__ }}"
~~~

### 14. Ошибки и исключения

~~~logql
{container=~"$container"} |~ "(?i)\\b(error|fatal|exception|panic)\\b" !~ `level=(info|debug|trace).*query=` | line_format "{{.container}}  {{ __line__ }}"
~~~
