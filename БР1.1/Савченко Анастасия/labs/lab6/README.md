# ЛР6. Мониторинг в Grafana

Мониторинг сервера и сервисов приложения из ЛР4. Разворачивается на сервер из ЛР5 ролью `monitoring` того же плейбука.

## Состав

| Контейнер | Образ | Назначение |
|---|---|---|
| `node-exporter` | `prom/node-exporter:v1.9.1` | метрики сервера: CPU, память, диск, сеть |
| `blackbox` | `prom/blackbox-exporter:v0.27.0` | проверка `/health` у gateway, auth, restaurant, booking |
| `prometheus` | `prom/prometheus:v3.4.1` | сбор и хранение метрик |
| `alloy` | `grafana/alloy:v1.9.1` | сбор логов контейнеров Docker |
| `loki` | `grafana/loki:3.5.1` | хранение логов |
| `grafana` | `grafana/grafana:12.0.2` | дашборд Restaurant Booking |

## Файлы

| Файл | Назначение |
|---|---|
| `monitoring/docker-compose.yml` | контейнеры мониторинга |
| `monitoring/prometheus/prometheus.yml` | цели Prometheus |
| `monitoring/blackbox/blackbox.yml` | модуль проверки HTTP 200 |
| `monitoring/alloy/config.alloy` | логи контейнеров в Loki |
| `monitoring/grafana/provisioning` | источники данных и подключение дашборда |
| `monitoring/grafana/dashboards/restaurant-booking.json` | дашборд |
| `../lab5/roles/monitoring` | роль Ansible для развёртывания |

## Запуск

Из каталога `lab5`:

```bash
ansible-playbook site.yml
```

Grafana открывается по адресу `http://<сервер>/grafana/`, пользователь `admin`, пароль хранится в `lab5/group_vars/all/vault.yml`.

## Отчёт

[ЛР6_Савченко Анастасия_БР1.1.pdf](ЛР6_Савченко%20Анастасия_БР1.1.pdf)
