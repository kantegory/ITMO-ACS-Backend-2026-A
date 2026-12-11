# Локальный мониторинг нагрузочных испытаний

Prometheus и Grafana для ЛР8. Работают **на ноутбуке** и ничего не занимают
в кластере: метрики kubelet/cAdvisor забираются через `kubectl proxy`,
результаты k6 приходят в Prometheus по remote-write. Поэтому нагрузочный
тест измеряет приложение, а не сам мониторинг.

```text
k6 (ноутбук) ──remote-write──▶ Prometheus :9090 ──▶ Grafana :3010
                                   ▲
                        kubectl proxy :8001
                                   ▲
                        API-сервер ──▶ kubelet /metrics, /metrics/cadvisor
```

## Требования

- `kubectl` с контекстом стенда (`make deploy` в `deploy/cloud` его настраивает);
- бинарник Prometheus: распаковать в `~/.local/opt` или указать `PROMETHEUS_BIN`;
- Docker и образ `grafana/grafana:12.4.13`.

Скачать Prometheus (Linux amd64):

```bash
curl -sL -o /tmp/prometheus.tgz \
  https://github.com/prometheus/prometheus/releases/download/v3.1.0/prometheus-3.1.0.linux-amd64.tar.gz
tar xzf /tmp/prometheus.tgz -C ~/.local/opt
```

## Запуск

```bash
cd deploy/cloud/monitoring
./start.sh
```

- Grafana: <http://127.0.0.1:3010> (admin/admin, анонимный доступ включён)
- Prometheus: <http://127.0.0.1:9090>
- k6: `K6_PROMETHEUS_RW_SERVER_URL=http://127.0.0.1:9090/api/v1/write`

Остановить: `./stop.sh`.

## Что собирается

| Источник | Метрики | Зачем |
|---|---|---|
| k6 remote-write | RPS, p95/p99, ошибки, число VU по сценариям | время отклика и пропускная способность |
| cAdvisor (`/metrics/cadvisor`) | CPU, память, CPU throttling, сеть по подам и контейнерам | узкие места, подбор requests/limits, проверка HPA |
| kubelet (`/metrics`) | состояние узла, поды, образы | здоровье стенда |

Узлы перечисляются в `.run/targets/*.json`; `refresh-targets.sh` пересобирает
их из `kubectl get nodes`. При масштабировании Cluster Autoscaler добавляет
узел — Prometheus подхватывает его сам через file_sd, перезапуск не нужен.

**Если узел появился уже после `start.sh`**, Prometheus не знает его адреса,
пока не перечитает список. Вызовите `./refresh-targets.sh` — файлы обновятся,
Prometheus перечитает их в течение 10 секунд. Метрики за прошедшее время с
нового узла не восстановятся, поэтому при долгих прогонах с автоскейлингом
проверяйте `curl -s localhost:9090/api/v1/targets | jq '.data.activeTargets[].labels.node'`.

## Дашборд

`grafana/dashboards/recipehub-loadtest.json` — источник истины, UI-правки не
сохраняются. Дашборд провижинится из git при старте Grafana.

## Если что-то не работает

- **`Grafana не поднялась`** — `docker logs recipehub-loadtest-grafana`.
  Частая причина: каталог `.run/grafana-data` принадлежит другому uid.
- **`promtool не принял`** — конфиг рендерится из `prometheus.yml.tmpl`,
  проверьте подстановку `@MON_DIR@`.
- **Таргеты `down`** — `kubectl proxy` жив? `curl 127.0.0.1:8001/version`.
  Лог: `.run/logs/kubectl-proxy.log`.
