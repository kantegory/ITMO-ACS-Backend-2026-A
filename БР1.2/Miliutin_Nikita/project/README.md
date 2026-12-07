# Сервис бронирования столиков

Это постоянный каталог исходного кода: `БР1.2/Miliutin_Nikita/project/`. Дальнейшие изменения бэкенда и мониторинга вносите сюда. Лабораторные работы остаются учебными снимками и не используются новым автоматическим деплоем.

## Состав

| Путь | Назначение |
| --- | --- |
| `src/`, `package*.json`, `tsconfig.json`, `Dockerfile` | Шесть микросервисов и сборка общего образа Node.js |
| `docker-compose.yml` | Действующий Compose-проект `br-lab4`, RabbitMQ и сервисы мониторинга |
| `monitoring/prometheus.yml`, `monitoring/blackbox.yml` | Метрики виртуальной машины и HTTP-проверки `/health` всех шести сервисов |
| `monitoring/loki.yml`, `monitoring/config.alloy` | Хранение и сбор логов запущенных Docker-контейнеров |
| `monitoring/grafana/` | Источники данных и дашборд Grafana: CPU, RAM, диск, сеть, доступность сервисов и логи |
| `nginx-grafana.conf`, `install-grafana-nginx.py` | Отдельный Nginx-фрагмент для Grafana и его безопасное подключение к существующему HTTPS-сайту lab4 |
| `.github/workflows/deploy-restaurant-booking.yml` | Workflow в корне репозитория, который деплоит этот каталог |

## Как работает автодеплой

После push в `main`, затронувшего этот каталог, GitHub Actions подключается к `193.233.16.27` по SSH. Он копирует код из `project/` в `/opt/br-lab4/app`, а конфигурации в `/opt/br-lab4/deploy`, собирает образ `br-lab4-app:1.0.0` **на сервере** и обновляет существующий Compose-проект `br-lab4`. Его прежний том RabbitMQ и пароль сохраняются. Если пароля администратора Grafana ещё нет, он один раз добавляется в существующий серверный `/opt/br-lab4/deploy/.env`. В Git файл `.env` не попадает.

API доступен по `https://193.233.16.27:8443/`, а Grafana — по `https://193.233.16.27:8443/grafana/`. Для обоих используется действующий IP-сертификат lab4. Скрипт добавляет к существующему сайту Nginx только подключение отдельного фрагмента с маршрутом `/grafana/`, проверяет `nginx -t` и перечитывает Nginx. Новый Gateway использует прежний локальный порт `127.0.0.1:13003`. Grafana слушает только `127.0.0.1:3007`; наружу она выходит через Nginx. Node Exporter использует порт `19100` сети хоста для Prometheus; перед первым запуском проверьте, что он свободен. Alloy читает логи всех Docker-контейнеров хоста, в том числе VPN, но не изменяет их.

Workflow не меняет WireGuard, `wg-easy`, VPN-панели, firewall или конфигурацию Docker. Из Nginx меняются только сайт `br-lab4.conf` и фрагмент `br-lab4-grafana.conf`; остальные сайты не затрагиваются. Workflow не выполняет `docker compose down`, глобальную очистку Docker и перезапуск Docker. Старый `deploy-lab4.yml` оставлен только для ручного запуска, чтобы два workflow не деплоили приложение одновременно. При обновлении кода контейнеры приложения могут пересоздаться; пользователи, брони и уведомления хранятся в памяти и тогда сбросятся.

## Настройка GitHub Secrets

В **Settings → Secrets and variables → Actions** добавьте секреты:

| Secret | Значение |
| --- | --- |
| `SSH_HOST` | `193.233.16.27`; workflow отклонит другой IP |
| `SSH_USER` | `root` или пользователь с доступом к `/opt/br-lab4` и Docker |
| `SSH_PRIVATE_KEY` | Полный приватный SSH-ключ без пароля; соответствующий публичный ключ должен быть в `authorized_keys` этого пользователя |
| `SSH_KNOWN_HOSTS` | Строка ключа сервера из `known_hosts`, fingerprint которой сверен с ключом сервера |

Новый workflow использует те же четыре Secrets, что и прежний lab4 workflow. Если они уже заполнены для `193.233.16.27`, заново добавлять их не нужно. Для сверки Ed25519: на сервере выполните `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, на своей машине — `ssh-keyscan -t ed25519 193.233.16.27 > /tmp/project_known_hosts` и `ssh-keygen -lf /tmp/project_known_hosts`. При совпадении fingerprint добавьте содержимое файла `/tmp/project_known_hosts` в `SSH_KNOWN_HOSTS`. Приватный ключ не добавляйте в репозиторий.

На сервере уже должны работать Docker Engine, `docker compose`, Nginx и таймер `br-lab4-certbot.timer`; также нужны `openssl` и `curl`. Перед первым деплоем проверьте свободные порты `3007` и `19100` командой `ss -lntp`. Файл `/opt/br-lab4/deploy/.env` с `RABBITMQ_PASSWORD` должен существовать — workflow специально не создаёт новый пароль для существующего тома RabbitMQ.

## Запуск и проверка

После добавления Secrets самостоятельно отправьте `project/` и новый workflow в ветку `main`. Можно также запустить **Actions → Deploy restaurant booking → Run workflow** вручную. Push, затронувший только `labs/`, не запускает этот деплой.

На сервере проверьте:

```bash
cd /opt/br-lab4/deploy
docker compose ps
nginx -t
systemctl is-active br-lab4-certbot.timer
curl -fsS https://193.233.16.27:8443/health
```

Откройте `https://193.233.16.27:8443/grafana/d/restaurant-booking` из интернета. Логин — `admin`, пароль находится только в `/opt/br-lab4/deploy/.env` на сервере. Анонимный вход отключён; HTTPS-соединение защищает форму входа. Через 15–30 секунд должны появиться графики ресурсов и статусы шести сервисов. Логи видны на дашборде и в **Explore → Loki** по запросу `{job="docker"}`. При отсутствии данных проверьте `docker compose logs prometheus loki alloy grafana node-exporter`.

Локальная сборка из каталога `project/`: `npm ci && npm run build`. Для локального запуска Compose нужны файл `.env` со строками `RABBITMQ_PASSWORD=...` и `GRAFANA_ADMIN_PASSWORD=...`, команда `docker build -t br-lab4-app:1.0.0 .`, затем `docker compose up -d --wait`. Не используйте новый пароль RabbitMQ с уже существующим томом.
