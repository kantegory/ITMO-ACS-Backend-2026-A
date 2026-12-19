# Мониторинг и логи

Всё про систему наблюдаемости: Prometheus, Grafana, Loki, Promtail, exporters,
метрики, логи, алерты и Sentry. Документ покрывает и Docker Compose-вариант, и
Kubernetes.

---

## 1. Что нужно показать

По заданию система мониторинга должна покрывать три вещи:

1. **Общее потребление CPU, disk, RAM, Network на ВМ** — метрики ОС;
2. **Healthcheck всех микросервисов** — доступны ли сервисы;
3. **Просмотр логов со всех контейнеров** на ВМ.

Дополнительно (на баллы): алерты на почту, Sentry.

---

## 2. Три столпа observability

| Столп | Что это | Инструмент |
|---|---|---|
| **Metrics** | числа во времени: CPU 40%, RPS 120 | Prometheus + exporters |
| **Logs** | текстовые события | Loki + Promtail |
| **Traces** | путь одного запроса через сервисы | (не реализовано) |

Метрики дёшевы и агрегируемы, отвечают на «что». Логи детальны и дороги,
отвечают на «почему».

---

## 3. Архитектура стека

```
                 ┌─────────────┐
   scrape ──────►│ Prometheus  │◄──── datasource ────┐
                 └──────┬──────┘                     │
                        │ scrape                     │
        ┌───────────────┼───────────────┐            │
        ▼               ▼               ▼            │
  node-exporter     cAdvisor     blackbox-exporter   │
   (метрики ОС)   (контейнеры)   (HTTP /health)      │
                                                    │
                 ┌─────────────┐                    │
   push ────────►│    Loki     │◄──── datasource ───┤
                 └──────┬──────┘                     │
                        │ push                       │
                 ┌─────────────┐                     │
                 │  Promtail   │  читает логи        │
                 └─────────────┘                     │
                                                    ▼
                                              ┌──────────┐
                                              │ Grafana  │
                                              └──────────┘
```

| Компонент | Роль |
|---|---|
| Prometheus | TSDB + сборщик метрик (pull) |
| node-exporter | метрики ОС: CPU, RAM, диск, сеть |
| cAdvisor | метрики контейнеров (только Docker Compose) |
| metrics-server | метрики контейнеров (только Kubernetes) |
| blackbox-exporter | HTTP-пробы `/health`, даёт `probe_success` |
| Loki | хранилище логов, индексирует только labels |
| Promtail | читает логи контейнеров, отправляет в Loki |
| Grafana | дашборды, Explore, алерты |

---

## 4. Теория Prometheus

### 4.1 Pull-модель

Prometheus **сам опрашивает** (scrape) эндпоинт `/metrics` каждого таргета раз в
`scrape_interval`. Это отличие от push-систем (StatsD, InfluxDB).

Плюс pull: Prometheus знает, что таргет жив — если scrape не удался, метрика
`up` = 0.

### 4.2 Модель данных

```
metric_name{label1="v1", label2="v2"} value timestamp
```

Пример: `node_cpu_seconds_total{cpu="0", mode="idle"} 12345.6 1796584676`

### 4.3 Основные запросы

```promql
# CPU % (загрузка)
100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))

# RAM used (GiB)
(node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / 1024^3

# Свободное место (GiB)
node_filesystem_avail_bytes{mountpoint="/"} / 1024^3

# Сеть
rate(node_network_receive_bytes_total{device!="lo"}[5m]) / 1024^2
rate(node_network_transmit_bytes_total{device!="lo"}[5m]) / 1024^2

# Health сервисов (1 = ok, 0 = down)
probe_success{job="service-health"}

# Все таргеты живы?
up
```

`rate()` применяется только к **счётчикам** (те, что монотонно растут).
К байтам свободного места `rate()` применять нельзя — это gauge.

### 4.4 Blackbox-паттерн

Сервисы не отдают `/metrics`, но отдают `/health`. Prometheus не может их
скрейпить напрямую. Решение — blackbox-exporter:

```yaml
- job_name: 'service-health'
  metrics_path: /probe
  params:
    module: [http_health]
  static_configs:
    - targets:
        - 'http://gateway:8000/health'
        - 'http://auth-user-service:8001/'
  relabel_configs:
    - source_labels: [__address__]
      target_label: __param_target
    - source_labels: [__param_target]
      target_label: instance
    - target_label: __address__
      replacement: blackbox-exporter:9115
```

Как это работает: Prometheus обращается не к сервису, а к
`blackbox-exporter:9115/probe?target=<url сервиса>`. Blackbox делает запрос и
возвращает `probe_success`.

Модуль в `blackbox.yml`:

```yaml
modules:
  http_health:
    prober: http
    timeout: 5s
    http:
      preferred_ip_protocol: ip4
      valid_status_codes: [200]
```

> Если сервис отвечает 404 на проверяемый путь — `probe_success` будет 0.
> Поэтому важно, чтобы target указывал на реально существующий эндпоинт.

---

## 5. Теория Loki и LogQL

Loki индексирует **только labels**, а не текст. Поэтому поиск идёт в два шага:
сначала фильтр по labels, потом по содержимому.

```logql
{container=~".+"}                    # все логи
{service="restaurant-service"}       # логи сервиса
{container=~".+"} |= "error"         # только строки с error
{container=~".+"} != "debug"         # исключить
sum(rate({container=~".+"} |= "error" [5m]))   # частота ошибок
```

Правило: **всегда** начинай с селектора labels в `{}`, иначе Loki сканирует всё.

---

## 6. Promtail

Задача: читать логи контейнеров и отправлять в Loki, проставляя labels.

### 6.1 Docker Compose

```yaml
scrape_configs:
  - job_name: docker
    docker_sd_configs:
      - host: unix:///var/run/docker.sock
        refresh_interval: 5s
    relabel_configs:
      - source_labels: ['__meta_docker_container_name']
        regex: '/(.*)'
        target_label: 'container'
      - source_labels: ['__meta_docker_container_log_stream']
        target_label: 'logstream'
      - source_labels: ['__meta_docker_container_label_com_docker_compose_service']
        target_label: 'service'
```

Нужен доступ к Docker socket:

```yaml
volumes:
  - /var/lib/docker/containers:/var/lib/docker/containers:ro
  - /var/run/docker.sock:/var/run/docker.sock:ro
```

### 6.2 Kubernetes

В k8s docker.sock нет. Promtail запускается **DaemonSet** и читает
`/var/log/pods` через hostPath:

```yaml
scrape_configs:
  - job_name: kubernetes-pods
    static_configs:
      - targets: [localhost]
        labels:
          job: kubernetes-pods
          __path__: /var/log/pods/*/*/*.log
    pipeline_stages:
      - regex:
          expression: '^/var/log/pods/(?P<namespace>[^_]+)_(?P<pod_name>[^_]+)_[^/]+/(?P<container_name>[^/]+)/'
      - labels:
          namespace:
          pod:
          container:
```

Проверить, какие labels реально есть в Loki:

```bash
kubectl -n restaurant exec deploy/prometheus -- \
  wget -qO- 'http://loki:3100/loki/api/v1/labels'
```

> Если вернулись `filename`, `job`, `service_name`, а `container` нет — regex
> в pipeline_stages не сработал, и запросы вида `{container=~".+"}` дадут пусто.
> В таком случае используй `{job="kubernetes-pods"}`.

---

## 7. Grafana

### 7.1 Provisioning datasources

Чтобы datasource создавался автоматически:

```yaml
apiVersion: 1
datasources:
  - name: Prometheus
    uid: prometheus          # фиксированный uid — на него ссылаются дашборды
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
  - name: Loki
    uid: loki
    type: loki
    access: proxy
    url: http://loki:3100
```

Без `uid` Grafana генерирует случайный идентификатор, и панели дашборда,
записанные с `"uid": "prometheus"`, покажут «No data».

### 7.2 Provisioning дашбордов

```yaml
apiVersion: 1
providers:
  - name: 'restaurant'
    type: file
    options:
      path: /var/lib/grafana/dashboards
```

JSON-дашборды кладутся в эту папку.

### 7.3 Панели дашборда

| Панель | Тип | Запрос |
|---|---|---|
| CPU | timeseries | `100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))` |
| RAM used (GiB) | timeseries | `(node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / 1024^3` |
| Free space (GiB) | timeseries | `node_filesystem_avail_bytes{mountpoint="/"} / 1024^3` |
| Inbound (MiB/s) | timeseries | `rate(node_network_receive_bytes_total{device!="lo"}[5m]) / 1024^2` |
| Outbound (MiB/s) | timeseries | `rate(node_network_transmit_bytes_total{device!="lo"}[5m]) / 1024^2` |
| Microservices health | stat | `probe_success{job="service-health"}` |
| Loki | logs | `{container=~".+"}` |

Для панели health настрой value mappings: `1 → UP` (зелёный), `0 → DOWN` (красный).

### 7.4 Доступ

Grafana опубликована только на `127.0.0.1`, поэтому нужен SSH-туннель.

**Docker Compose:**

```powershell
ssh -L 3000:127.0.0.1:3000 allah@82.179.250.71
```

**Kubernetes** — два окна:

```bash
# окно 1 на сервере
kubectl -n restaurant port-forward svc/grafana 3000:3000
```
```powershell
# окно 2 на ПК
ssh -N -L 3000:127.0.0.1:3000 allah@82.179.250.71
```

Браузер: `http://localhost:3000`, логин `admin`, пароль из `GRAFANA_PASSWORD`.

---

## 8. Формат дашборда

Grafana 13 экспортирует дашборд в формате `dashboard.grafana.app/v2`, где панели
лежат в `spec.elements`. Grafana 10.4 такой файл откроет **пустым** — она ждёт
классический формат:

```json
{
  "panels": [ { "id": 1, "title": "CPU", "type": "timeseries", "gridPos": {...}, "targets": [...] } ],
  "schemaVersion": 39,
  "templating": { "list": [] },
  "time": { "from": "now-6h", "to": "now" }
}
```

Готовый классический дашборд: `project/Dashboard LR6.json`.

---

## 9. Алерты (дополнительное задание)

Минимальный алерт в Grafana:

- Query: `probe_success{job="service-health"} < 1`
- Condition: `for: 2m`
- Contact point: Email

SMTP настраивается в `grafana.ini`:

```ini
[smtp]
enabled = true
host = smtp.example.com:587
user = alerts@example.com
password = <пароль>
from_address = alerts@example.com
```

Альтернатива — Alertmanager в Prometheus (`rules.yml` + `alertmanager.yml`).

---

## 10. Sentry (дополнительное задание)

Sentry собирает исключения и трейсы.

- **Cloud** — `sentry.io`, бесплатный тариф.
- **Self-hosted** — `docker compose` из `getsentry/self-hosted`.

Подключение в сервисе:

```ts
import * as Sentry from '@sentry/node';
Sentry.init({ dsn: process.env.SENTRY_DSN, tracesSampleRate: 1.0 });
```

---

## 11. Проблемы и решения

### 11.1 `probe_success` всегда 0

Prometheus не может достучаться до `/health`. Проверь:

```bash
kubectl -n restaurant exec deploy/prometheus -- \
  wget -qO- 'http://localhost:9090/api/v1/targets' | grep -o '"health":"[a-z]*"'
```

Причина обычно в том, что сервис отдаёт 404 на проверяемый путь, или имя
сервиса в `targets` не резолвится.

### 11.2 Targets DOWN

Сервис не в той сети. В Compose — проверь `networks: [internal]`, в k8s — что
`Service` существует и селектор совпадает с labels пода.

### 11.3 Нет логов в Loki

- Promtail не видит файлы: проверь `kubectl -n restaurant exec ds/promtail -- ls /var/log/pods`.
- Loki не принимает: `error sending batch ... 500 Internal Server Error` — обычно
  перегрузка, повтори позже.
- Запрос по несуществующему label: сверь `api/v1/labels`.

### 11.4 Grafana пустая

Datasource не создан. Проверь `Connections → Data sources → Save & test`.

### 11.5 «No data» в панелях

Смотри 11.4 и раздел 7.1: у datasource должен быть `uid`, совпадающий с тем,
что в JSON дашборда.

### 11.6 Grafana тормозит

Начиная с Grafana 11 включён `grafana-apiserver`. На HDD запросы `/dashboards`
упираются в таймаут:

```
time_ms=120207 ... path=/dashboards status=500
grafana-apiserver ... "http: Handler timeout"
```

Решение — зафиксировать версию 10.4:

```yaml
image: grafana/grafana:10.4.19
```

### 11.7 cAdvisor `RunContainerError` в k3d

`privileged: true` в k3d не разрешён. В Kubernetes cAdvisor не нужен —
метрики контейнеров даёт встроенный `metrics-server`:

```bash
kubectl top pods -n restaurant
kubectl top nodes
```

### 11.8 `mountpoint="/"` не существует

В k3d node-exporter видит файловую систему **контейнера-узла**, а не физического
хоста. Проверь реальные значения:

```bash
kubectl -n restaurant exec deploy/prometheus -- \
  wget -qO- 'http://localhost:9090/api/v1/label/mountpoint/values'
```

И подставь существующий, например `mountpoint="/etc/hosts"`.

---

## 12. Проверочные команды

```bash
# все поды мониторинга
kubectl -n restaurant get pods -l 'app in (prometheus,grafana,loki,promtail,node-exporter,blackbox-exporter)'

# targets
kubectl -n restaurant exec deploy/prometheus -- wget -qO- 'http://localhost:9090/api/v1/targets'

# health сервисов
kubectl -n restaurant exec deploy/prometheus -- \
  wget -qO- 'http://localhost:9090/api/v1/query?query=probe_success%7Bjob%3D%22service-health%22%7D'

# labels в Loki
kubectl -n restaurant exec deploy/prometheus -- wget -qO- 'http://loki:3100/loki/api/v1/labels'

# логи promtail
kubectl -n restaurant logs ds/promtail --tail=30
```

---

## 13. Что приложить к отчёту

1. Схема стека.
2. Скриншот Prometheus `/targets` — все UP.
3. Скриншоты панелей: CPU, RAM, диск, сеть.
4. Скриншот `probe_success` по всем сервисам.
5. Скриншот логов в Explore (LogQL).
6. Демонстрация DOWN → UP: останови сервис, покажи `probe_success=0`, верни.
7. (доп.) скриншот письма алерта / Sentry.

---

## См. также

- [Архитектура приложения и сервисы](architecture-and-services.md)
- [Автоматизация настройки сервера](server-automation-settings.md)
- [Развёртывание в Kubernetes](kubernetes-deployment.md)
