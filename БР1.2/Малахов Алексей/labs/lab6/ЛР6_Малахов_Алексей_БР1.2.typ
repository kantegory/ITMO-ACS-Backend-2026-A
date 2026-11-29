#set page(
  paper: "a4",
  margin: (top: 2cm, bottom: 2cm, left: 3cm, right: 1.5cm),
)

#set text(
  font: ("Times New Roman", "Liberation Serif"),
  size: 14pt,
  lang: "ru",
)

#set par(justify: true)

#show heading: it => {
  set text(size: 14pt)
  it
  v(0.5cm)
}

#show raw.where(block: true): set text(size: 10pt)

#align(center)[
  #text(weight: "bold")[
    САНКТ-ПЕТЕРБУРГСКИЙ НАЦИОНАЛЬНЫЙ\
    ИССЛЕДОВАТЕЛЬСКИЙ УНИВЕРСИТЕТ ИТМО
  ]
]

#v(4cm)

#align(center)[
  #text(size: 18pt)[*Дисциплина:* Бэк-энд разработка]
  #v(0.5cm)
  #text(size: 18pt)[Отчет]
  #v(0.5cm)
  #text(size: 18pt)[Лабораторная работа №6]
]

#v(3cm)

#align(right)[
  Выполнил:
  #v(0.3cm)
  Малахов Алексей Витальевич
  #v(0.3cm)
  Группа К3439
  #v(0.8cm)
  Проверил:\
  Добряков Д. И.
]

#v(1fr)

#align(center)[
  Санкт-Петербург

  2026 г.
]

#pagebreak()

= Задача

Настроить мониторинг микросервисов средствами Grafana. Дашборд должен показывать:
1. потребление CPU, диска, RAM и сети на ВМ;
2. healthcheck всех микросервисов;
3. логи всех контейнеров на ВМ.

Дополнительно: alert на изменение healthcheck с отправкой письма.

= Ход работы

== Стек

Мониторинг поднят на том же сервере, что в ЛР5, отдельным compose-проектом `/opt/monitoring`. Развёртывание — Ansible-ролью `monitoring`.

#figure(
  image("img/stack.png", width: 100%),
  caption: [Схема мониторинга],
)

- *node-exporter* — метрики ВМ. Запущен в сети хоста (`network_mode: host`, `pid: host`), иначе показывал бы сеть контейнера, а не машины.
- *blackbox-exporter* — healthcheck: ходит на `GET /health` каждого сервиса и проверяет TCP-порты postgres и rabbitmq.
- *Prometheus* — собирает метрики, хранит 7 дней, проверяет правила алертов.
- *Alertmanager + Mailpit* — отправка писем. Mailpit — SMTP-сервер с веб-интерфейсом, письма видны в браузере.
- *Promtail + Loki* — логи всех контейнеров через `docker.sock`.
- *Grafana* — источники данных и дашборд подключаются через provisioning.

Все порты слушают только `127.0.0.1`, Grafana открывается через SSH-туннель.

== Healthcheck в сервисах

В каждый сервис добавлен `/health`, который проверяет не только процесс, но и подключение к БД. Изменение выкатилось автодеплоем из ДЗ6.

```ts
this.app.get('/health', async (_req, res) => {
    try {
        await dataSource.query('SELECT 1');
        res.json({ status: 'ok', service: 'auth-service', db: 'up' });
    } catch {
        res.status(503).json({ status: 'error', service: 'auth-service', db: 'down' });
    }
});
```

Prometheus опрашивает их через blackbox, имя сервиса вытаскивается в лейбл `service`:

```yaml
  - job_name: health
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
          - http://api-gateway:8000/health
          - http://auth-service:3001/health
          # ... остальные 5 сервисов
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        regex: 'http://([^:]+):.*'
        target_label: service
      - target_label: __address__
        replacement: blackbox:9115
```

== Логи

Promtail находит все контейнеры через `docker_sd_configs` и ставит лейблы `container`, `service`, `project`:

```yaml
scrape_configs:
  - job_name: docker
    docker_sd_configs:
      - host: unix:///var/run/docker.sock
    relabel_configs:
      - source_labels: [__meta_docker_container_name]
        regex: '/(.*)'
        target_label: container
      - source_labels: [__meta_docker_container_label_com_docker_compose_service]
        target_label: service
    pipeline_stages:
      - docker: {}
```

== Дашборд

Дашборд хранится в репозитории (`grafana/dashboards/rental.json`) и состоит из трёх секций.

#set text(size: 11pt)
#table(
  columns: (auto, 1fr),
  table.header([*Панель*], [*Запрос*]),
  [CPU, %], [`100 - avg(rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100`],
  [RAM, %], [`(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100`],
  [Диск /], [`1 - node_filesystem_avail_bytes / node_filesystem_size_bytes` для `/`],
  [Сеть], [`rate(node_network_receive_bytes_total[2m]) * 8`, transmit],
  [Диск I/O], [`rate(node_disk_read_bytes_total[2m])`, `written`],
  [Статус сервисов], [`probe_success{job=~"health|health-tcp"}`, 1 → UP, 0 → DOWN],
  [Время ответа], [`probe_duration_seconds{job="health"}`],
  [Логи], [`{container=~"$container"} |~ "$search"`],
  [Ошибки], [`{container=~"$container"} |~ "(?i)(error|exception|fail)"`],
)
#set text(size: 14pt)

#figure(
  image("img/dash-resources.png", width: 100%),
  caption: [Ресурсы ВМ],
)

CPU около 100% до 17:33 — после переустановки ОС в фоне работал `unattended-upgrade`, после его завершения загрузка упала до ~25%.

#figure(
  image("img/dash-health-up.png", width: 100%),
  caption: [Healthcheck: все 9 проверок проходят],
)

#figure(
  image("img/dash-logs.png", width: 100%),
  caption: [Логи контейнеров с фильтром по контейнерам],
)

== Алерт на email

Правило в Prometheus: если healthcheck не проходит больше минуты — алерт.

```yaml
- alert: ServiceDown
  expr: probe_success{job=~"health|health-tcp"} == 0
  for: 1m
  labels:
    severity: critical
  annotations:
    summary: "Сервис {{ $labels.service }} недоступен"
```

Alertmanager отправляет письмо при срабатывании и при восстановлении (`send_resolved: true`):

```yaml
global:
  smtp_smarthost: mailpit:1025
  smtp_from: alertmanager@48-102-171-97.sslip.io
  smtp_require_tls: false
receivers:
  - name: email
    email_configs:
      - to: admin@example.com
        send_resolved: true
```

Проверка: остановил `review-service` (`docker compose stop review-service`). Через минуту алерт перешёл в firing, на дашборде сервис стал красным. После запуска пришло письмо о восстановлении.

#figure(
  image("img/dash-health-down.png", width: 100%),
  caption: [review-service остановлен],
)

#figure(
  image("img/mail-firing.png", width: 90%),
  caption: [Письмо об алерте],
)

#figure(
  image("img/mail-inbox.png", width: 90%),
  caption: [Письма FIRING и RESOLVED],
)

= Вывод

Настроен мониторинг на Prometheus, Loki и Grafana. Дашборд показывает ресурсы ВМ, состояние всех сервисов с проверкой БД и логи всех контейнеров. Дополнительно настроен алерт на падение сервиса с отправкой письма о сбое и восстановлении.
