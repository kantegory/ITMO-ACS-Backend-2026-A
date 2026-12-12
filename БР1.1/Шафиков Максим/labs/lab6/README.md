# ЛР6. Мониторинг Job Search API

Стек работает рядом с развёртыванием ЛР4/ЛР5. Prometheus собирает метрики ВМ с Node Exporter и результаты сетевых проверок с Blackbox Exporter. Alloy обнаруживает контейнеры Docker и отправляет их логи в Loki с меткой `container`. Grafana автоматически загружает оба источника данных и дашборд из `grafana/jobsearch.json`.

## Запуск

Скопировать каталог `lab6` на Ubuntu-ВМ с Docker Compose и запущенным Job Search API. Стек ожидает сеть `jobsearch_default` и DNS-имена `api` и `db` из Compose ЛР4. Выполнить на ВМ из копии каталога.

```bash
sudo bash setup.sh
sudo docker compose ps
```

Учебная ВМ имеет около 1 ГБ RAM. На ней включён swap объёмом 1 ГБ, чтобы разгрузить память во время первого запуска. Готовность Grafana после запуска можно проверить командой `curl -fsS http://127.0.0.1:3000/api/health`.

Сценарий определяет адрес Docker bridge и создаёт `.env` со случайным паролем Grafana при первом запуске. Имя пользователя — `admin`. Получить пароль на ВМ можно командой `sudo sed -n 's/^GRAFANA_ADMIN_PASSWORD=//p' .env`.

С устройства открыть SSH-туннель и перейти к [дашборду Grafana](http://127.0.0.1:3000/d/jobsearch-lab6/monitoring-job-search-api).

```bash
ssh -N -L 3000:127.0.0.1:3000 root@77.105.135.190
```

## Проверка

Дашборд показывает CPU, RAM, корневой диск, входящий и исходящий сетевой трафик. Job Search API проверяется запросом `GET /v1/skills` с ожидаемым HTTP 200. PostgreSQL проверяется отдельным TCP-подключением к порту 5432. Маршрут API дополнительно проверяет чтение данных из PostgreSQL.

Остановка контейнера API переводит его индикатор в `DOWN` после следующей проверки. После запуска контейнера статус возвращается в `UP`. Проверки выполняются каждые 10 секунд. Для просмотра логов отдельного контейнера в Grafana Explore можно выполнить запрос `{container="jobsearch-api-1"}`.

Grafana принимает соединения только через loopback сервера. Prometheus, Loki и Blackbox Exporter доступны в Docker-сети, а Node Exporter слушает адрес Docker bridge. Данные и позиции чтения логов хранятся в именованных томах Compose.
