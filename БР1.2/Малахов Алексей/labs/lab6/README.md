# ЛР6: мониторинг ресурсов ВМ, healthcheck сервисов и логи

Стек мониторинга разворачивается Ansible-ролью `monitoring` на тот же сервер,
что и в ЛР5, отдельным compose-проектом `/opt/monitoring` рядом с приложением `/opt/rental`.

## Схема

```mermaid
flowchart LR
    subgraph vps["VPS"]
        subgraph app["/opt/rental (сеть rental_app-network)"]
            svc["7 сервисов<br/>GET /health"]
            db[(postgres)]
            mq[[rabbitmq]]
        end

        subgraph mon["/opt/monitoring"]
            ne["node-exporter<br/>(сеть хоста)"]
            bb[blackbox-exporter]
            prom[Prometheus]
            am[Alertmanager]
            mail[Mailpit]
            pt[Promtail]
            loki[Loki]
            gf[Grafana]
        end

        sock[["/var/run/docker.sock<br/>/var/lib/docker/containers"]]
    end

    prom -->|scrape :9100| ne
    prom -->|/probe| bb
    bb -->|HTTP /health| svc
    bb -->|TCP| db & mq
    prom -->|ServiceDown| am -->|SMTP| mail
    pt --> sock
    pt -->|push| loki
    gf --> prom & loki
    user([браузер]) -.->|SSH-туннель :3000| gf
```

| Пункт задания | Чем закрыт |
|---|---|
| CPU, disk, RAM, network ВМ | node-exporter → Prometheus |
| Healthcheck всех микросервисов | `GET /health` в каждом сервисе (с `SELECT 1` в БД) + blackbox-exporter; TCP-проверка postgres и rabbitmq |
| Логи всех контейнеров ВМ | Promtail (docker_sd по docker.sock) → Loki |
| Доп.: алерт на email | правило `ServiceDown` → Alertmanager → SMTP (Mailpit) |

Promtail с 02.03.2026 в EOL, но для ЛР разрешён и проще в настройке; конфиг
переносится в Alloy командой `alloy convert --source-format=promtail`.

## Дашборд `Rental: ВМ, сервисы, логи`

[`monitoring/grafana/dashboards/rental.json`](monitoring/grafana/dashboards/rental.json),
подключается через provisioning, правится только в репозитории.

| Секция | Панель | Запрос |
|---|---|---|
| Ресурсы ВМ | CPU | `100 - avg(rate(node_cpu_seconds_total{mode="idle"}[2m])) * 100` |
| | RAM | `(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100` |
| | Диск / | `(1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"}) * 100` |
| | Сеть | `rate(node_network_receive_bytes_total{device!~"lo\|veth.*\|br-.*\|docker.*"}[2m]) * 8` (и transmit) |
| | Диск I/O | `rate(node_disk_read_bytes_total[2m])`, `rate(node_disk_written_bytes_total[2m])` |
| Healthcheck | Доступно / всего | `sum(probe_success{job=~"health\|health-tcp"})`, `count(...)` |
| | Статус (UP/DOWN) | `probe_success{job=~"health\|health-tcp"}` + value mapping |
| | История | то же, панель state-timeline |
| | Время ответа | `probe_duration_seconds{job="health"}` |
| Логи | Объём | `sum by (container) (count_over_time({container=~"$container"}[1m]))` |
| | Логи | `{container=~"$container"} \|~ "$search"` |
| | Ошибки | `{container=~"$container"} \|~ "(?i)(error\|exception\|fail)"` |

Переменные: `container` (список из Loki, multi-select), `search` (текстовый фильтр).

## Запуск

```bash
cd labs/lab6
ansible-playbook monitoring.yml --private-key ~/.ssh/<ключ>

# доступ (всё слушает 127.0.0.1 на сервере)
ssh -N -L 3000:127.0.0.1:3000 -L 8025:127.0.0.1:8025 -L 9090:127.0.0.1:9090 root@48.102.171.97
# Grafana http://localhost:3000 (просмотр без логина, admin — пароль в vault)
# Mailpit http://localhost:8025, Prometheus http://localhost:9090
```

Пароль admin Grafana: `ansible-vault view group_vars/all/vault.yml`.

## Демонстрация алерта

```bash
ssh root@48.102.171.97 'cd /opt/rental && docker compose stop review-service'
# ~1.5 мин: probe_success=0 → pending → firing → письмо [FIRING:1] ServiceDown review-service
ssh root@48.102.171.97 'cd /opt/rental && docker compose start review-service'
# письмо [RESOLVED]
```

## Решения

- **blackbox вместо `up` сервисов**: у сервисов нет `/metrics`, а `up` показывает
  только, что отвечает экспортер. blackbox ходит на настоящий `/health`, который
  проверяет и сам процесс, и БД.
- **node-exporter в сети хоста** (`network_mode: host`, `pid: host`) — иначе он
  видел бы сеть контейнера, а не ВМ. Порт 9100 в ufw открыт только для docker-подсетей.
- **Ничего не публикуется наружу**: Grafana/Prometheus/Alertmanager/Mailpit
  на `127.0.0.1`, доступ — SSH-туннель. Поэтому в Grafana включён анонимный
  просмотр (Viewer); редактирование — только admin.
- **Mailpit** вместо реального SMTP — письма видны в веб-интерфейсе, для боевой
  почты достаточно поменять `smtp_smarthost` и логин в `alertmanager.yml`.
- **Хранение**: Prometheus 7 дней, Loki 7 дней (`retention_period: 168h`).
