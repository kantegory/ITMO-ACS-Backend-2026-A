# ЛР4 — Развёртывание приложения на сервере
**Бородин Максим, БР1.1**

Для развёртывания взял микросервисы из [ЛР2](../lab2). Nginx проксирует запросы на API Gateway. PostgreSQL, Redpanda и остальные сервисы доступны внутри сети Docker.

## Подготовка ВМ

Нужна чистая Ubuntu 24.04. Для Yandex Cloud описание ВМ находится в [infra/base](../lab7/infra/base). HTTP доступен извне, SSH только с разрешённых адресов. На ВМ выполняю команды из терминала.

```bash
sudo apt-get update
sudo apt-get install -y git curl openssl nginx docker.io docker-compose-v2
sudo systemctl enable --now docker nginx
sudo usermod -aG docker "$USER"
sudo install -d -m 750 -o "$USER" -g "$(id -gn)" /opt/restaurant-booking
```

Затем захожу по SSH ещё раз и запускаю сервисы.

```bash
cd /opt/restaurant-booking
git clone -b main --single-branch https://github.com/100bench/ITMO-ACS-Backend-2026-A.git repo
(umask 077; set -C; printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env)
export ROOT="$PWD"
cd 'repo/БР1.1/Бородин Максим/labs/lab2'
docker compose --env-file "$ROOT/.env" -p booking -f docker-compose.yaml -f ../lab4/docker-compose.yaml up --build -d
docker compose -p booking ps -a
```

Пароль и ключ генерируются один раз. Формат файла — [.env.example](.env.example). Миграции трёх БД должны завершиться с кодом 0.

## Nginx

```bash
sudo install -m 644 ../lab4/nginx/restaurant-booking.conf /etc/nginx/sites-available/restaurant-booking
sudo ln -sfn ../sites-available/restaurant-booking /etc/nginx/sites-enabled/restaurant-booking
# На чистой ВМ отключаю стандартную страницу Ubuntu
sudo unlink /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -f http://127.0.0.1:8080/health
```

## Проверка

С другой машины выполняю `curl -i http://<IP>/restaurants`. Ожидаю 200 и список ресторанов. `/metrics` и `/health` через Nginx должны вернуть 404. Для HTTP использую только тестовые данные. Коллекция для проверки бронирования — [ДЗ9](../../homeworks/hw9/docs/postman).

Остановка из папки ЛР2 — `docker compose -p booking down`. Данные PostgreSQL остаются в томе.

Локально проверил конфиг в Nginx 1.28. Команда `nginx -t` прошла, `/restaurants` и `/api-docs/` вернули 200, `/metrics`, `/live` и `/health` — 404. Развёртывание на внешней ВМ пока не проверял.
