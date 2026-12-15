# ЛР4. Развёртывание RecipeHub

RecipeHub из ЛР3 работает на VPS `recipehub-lab4` под Ubuntu 24.04 LTS. Публичный адрес проверки — [http://85.198.66.236/healthz](http://85.198.66.236/healthz).

```mermaid
flowchart LR
    client[Внешний клиент] -->|HTTP 80| nginx[Nginx на VPS]
    nginx -->|127.0.0.1:8080| gateway[Gateway]
    gateway --> services[Пять Go-сервисов]
    services --> postgres[PostgreSQL]
    services --> rabbitmq[RabbitMQ]
```

## 1. Подготовка VPS

На сервере установите Docker Engine, Buildx и плагин Compose из официального репозитория. Добавьте Nginx, Git и curl. Для SSH и HTTP разрешите входящие подключения к `22/tcp` и `80/tcp`. Команды для сервера ниже выполняются от `root`. [Установка Docker Engine на Ubuntu](https://docs.docker.com/engine/install/ubuntu/#install-using-the-apt-repository)

```bash
apt-get update
apt-get install -y ca-certificates nginx git curl openssl ufw
ufw allow 22/tcp
ufw allow 80/tcp
ufw --force enable
systemctl enable --now docker nginx
```

## 2. Загрузка файлов и настройка окружения

На локальной машине выполните команды из каталога `labs`. Если разворачиваете на другом VPS, подставьте его IP во всех командах.

```text
ssh root@85.198.66.236 'install -d -m 0700 /opt/recipehub/lab3 /opt/recipehub/lab4/nginx'
scp -r lab3/cmd lab3/docker lab3/docs lab3/internal lab3/go.mod lab3/go.sum lab3/.dockerignore lab3/docker-compose.yml root@85.198.66.236:/opt/recipehub/lab3/
scp lab4/compose.server.yaml lab4/.env.example root@85.198.66.236:/opt/recipehub/lab4/
scp lab4/nginx/recipehub.conf root@85.198.66.236:/opt/recipehub/lab4/nginx/
```

При первом запуске создайте `/opt/recipehub/lab4/.env` из [`.env.example`](.env.example) с правами `0600`. Для каждой из пяти переменных отдельно сгенерируйте значение через `openssl rand -hex 32`. При повторном развёртывании используйте существующий `.env`, чтобы сохранить доступ к PostgreSQL и RabbitMQ.

## 3. Сборка и запуск

На VPS примените базовый Compose-файл ЛР3 и серверные настройки ЛР4 вместе. На VPS с 2 ГБ RAM образы собирались последовательно.

```bash
cd /opt/recipehub
compose=(docker compose --env-file lab4/.env -f lab3/docker-compose.yml -f lab4/compose.server.yaml)
"${compose[@]}" config --quiet
for service in gateway identity-service catalog-service recipe-service blog-service engagement-service; do
    "${compose[@]}" build "$service" || exit 1
done
"${compose[@]}" up -d --no-build --wait --wait-timeout 240
"${compose[@]}" ps
curl -fsS http://127.0.0.1:8080/healthz
```

При первом запуске PostgreSQL создаёт пять прикладных баз. Go-сервисы применяют миграции при старте. PostgreSQL и RabbitMQ доступны по именам контейнеров в сети Compose, а Gateway опубликован на `127.0.0.1:8080`.

## 4. Подключение Nginx

На выделенном VPS установите [`recipehub.conf`](nginx/recipehub.conf) как сайт по умолчанию. Файл со стандартным сайтом Ubuntu остаётся в `sites-available`.

```bash
install -m 0644 /opt/recipehub/lab4/nginx/recipehub.conf /etc/nginx/sites-available/recipehub.conf
ln -sfn /etc/nginx/sites-available/recipehub.conf /etc/nginx/sites-enabled/recipehub.conf
if [ "$(readlink /etc/nginx/sites-enabled/default)" = /etc/nginx/sites-available/default ]; then
    unlink /etc/nginx/sites-enabled/default
fi
nginx -t && systemctl reload nginx
```

## 5. Проверка снаружи

С локальной машины откройте [healthz](http://85.198.66.236/healthz) и [справочник типов блюд](http://85.198.66.236/api/v1/dish-types). Для полного прогона импортируйте [коллекцию ЛР4](postman/RecipeHub-LR4.postman_collection.json) в Postman или выполните команду из `labs/lab4`.

```bash
npx --yes --package=newman@6.2.3 -- newman run ./postman/RecipeHub-LR4.postman_collection.json --bail failure
```

Коллекция использует `baseUrl` с публичным IP и создаёт тестовые данные при каждом прогоне. Последний запрос печатает `LR4_RECIPE_ID`. Для проверки сохранности данных остановите стек командой `"${compose[@]}" stop`, снова запустите его через `up -d --no-build --wait --wait-timeout 240` и откройте `/api/v1/recipes/<ID>` через Nginx.
