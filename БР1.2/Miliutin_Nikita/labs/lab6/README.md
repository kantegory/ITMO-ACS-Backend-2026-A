# Лабораторная работа № 6 — мониторинг сервиса бронирования

Lab6 — самостоятельная копия приложения из `lab3` с конфигурацией Docker Compose из `lab5`. Предыдущие лабораторные не меняются. Мониторинг рассчитан на Linux-хост с Docker и Docker Compose. Деплой на сервер в рамках подготовки работы не выполнялся.

## Что реализовано

- Grafana показывает загрузку CPU, RAM, корневого диска и сетевой трафик виртуальной машины.
- Prometheus через Blackbox Exporter опрашивает `/health` у Gateway, Auth, Restaurants, Tables, Reservations и Notifications. Статус каждого отображается как 1 или 0.
- Grafana Alloy читает логи **всех запущенных Docker-контейнеров хоста** через Docker socket, передаёт их в Loki. Логи можно видеть на том же дашборде и в Explore.
- Prometheus и Loki автоматически добавляются в Grafana; дашборд загружается из файла при запуске.
- У Gateway добавлен `/health`; остальные пять эндпоинтов уже были в приложении.

## Файлы

| Файл | Назначение |
| --- | --- |
| `docker-compose.yml` | Приложение, RabbitMQ, Grafana, Prometheus, Node Exporter, Blackbox Exporter, Loki и Alloy, тома и сети |
| `Dockerfile`, `src/`, `package*.json`, `tsconfig.json` | Сборка и код приложения |
| `.dockerignore` | Исключает секреты и лишние файлы из контекста сборки |
| `monitoring/prometheus.yml` | Опрос метрик хоста и HTTP healthcheck сервисов |
| `monitoring/blackbox.yml` | Правило HTTP-проверки со статусом 200 |
| `monitoring/loki.yml` | Хранение логов Loki в локальном томе |
| `monitoring/config.alloy` | Обнаружение Docker-контейнеров и отправка их логов в Loki |
| `monitoring/grafana/provisioning/` | Автоматическое подключение источников и дашборда |
| `monitoring/grafana/dashboards/lab6.json` | Панели Grafana |
| `REPORT.docx` | Краткий отчёт и места для двух скриншотов |

## Запуск

На Linux-машине нужны Docker Engine, плагин `docker compose`, доступ к Docker daemon и свободные локальные порты `13006`, `3006` и `9100`. Перейдите в каталог `lab6`. Если запускаете на удалённом сервере, сначала скопируйте туда **весь** каталог `lab6` и выполняйте команды на сервере. Например, с локального компьютера из каталога `labs`:

```bash
scp -r lab6 root@48.102.214.20:/opt/
ssh root@48.102.214.20
cd /opt/lab6
```

Создайте локальный файл `.env` на той машине, где запускается Compose. Он игнорируется Git; сохраните пароль Grafana для входа.

```bash
printf 'RABBITMQ_PASSWORD=%s\nGRAFANA_ADMIN_PASSWORD=%s\n' \
  "$(openssl rand -hex 24)" "$(openssl rand -hex 16)" > .env
chmod 600 .env
docker build -t br-lab6-app:1.0.0 .
docker compose up -d --wait
```

Если повторно запускаете проект с уже существующим томом RabbitMQ, **сохраните прежний `.env`**: новый пароль в файле не изменит пароль созданного пользователя RabbitMQ.

API доступен на сервере по `http://127.0.0.1:13006/`, Grafana — по `http://127.0.0.1:3006/` (логин `admin`, пароль из `.env`). Порты опубликованы только на loopback, поэтому для просмотра с компьютера откройте SSH-туннель:

```bash
ssh -L 3006:127.0.0.1:3006 -L 13006:127.0.0.1:13006 root@48.102.214.20
```

После этого откройте `http://127.0.0.1:3006/d/restaurant-lab6` в браузере. Если эти порты заняты локально, измените левую часть `-L`.

## Проверка

На сервере из каталога `lab6`:

```bash
docker compose ps
curl -fsS http://127.0.0.1:13006/health
docker compose logs --tail=30 prometheus loki alloy grafana
```

В Grafana откройте дашборд **Lab 6 — мониторинг бронирования** в папке **Lab 6**. Через 15–30 секунд должны появиться графики ресурсов и шесть статусов «Доступен». В панели логов выберите удобный интервал времени. В **Explore → Loki** запрос `{job="docker"}` покажет логи контейнеров, включая контейнеры не из этого Compose-проекта. Для отдельного контейнера используйте `{job="docker",container="br-lab6-gateway-1"}` (точное имя смотрите в `docker compose ps`).

Если статус сервиса равен 0, проверьте его лог и `/health`. Если нет метрик хоста, проверьте `docker compose logs node-exporter prometheus` и доступность порта 9100 на хосте. Если нет логов, проверьте `docker compose logs alloy loki`; Alloy нужен доступ к `/var/run/docker.sock` и Docker-контейнеры с драйвером логов, поддерживаемым Docker API. После появления новых записей обновите временной интервал Grafana.

Для остановки используйте `docker compose down`. Именованные тома сохраняют метрики, логи, настройки Grafana и данные RabbitMQ; `down -v` удалит их.
