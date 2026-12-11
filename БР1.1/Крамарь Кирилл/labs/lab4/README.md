# ЛР4. Развёртывание сервиса рецептов

Публичная документация стенда: http://90.156.214.237/docs/public/. Используйте одноразовые учебные данные: адрес работает по HTTP. Путь запроса: клиент → Nginx (порт 80) → API Gateway (127.0.0.1:8000 на ВМ) → сервис в сети Compose. Три PostgreSQL и RabbitMQ доступны внутри этой сети. Данные хранятся в именованных томах.

## Повторное развёртывание на чистой Ubuntu 24.04

1. Разрешить вход на TCP 80 и доступ администратора по SSH в группе безопасности ВМ. Скопировать содержимое этого каталога на сервер в ~/itmo-lab4. Файл .env генерируется на сервере.

2. Установить зависимости и запустить приложение:

```sh
sudo apt-get update
sudo apt-get -o DPkg::Lock::Timeout=300 install -y docker.io docker-buildx docker-compose-v2 nginx openssl
sudo systemctl enable --now docker nginx
cd ~/itmo-lab4
test -f .env || ./init-env.sh
sudo docker compose config --quiet
sudo docker compose up -d --build --wait --wait-timeout 240
```

3. На выделенной учебной ВМ заменить стандартную приветственную страницу Ubuntu конфигурацией проекта:

```sh
sudo install -m 644 nginx.conf /etc/nginx/sites-available/itmo-lab4
sudo ln -sfn /etc/nginx/sites-available/itmo-lab4 /etc/nginx/sites-enabled/itmo-lab4
if [ "$(readlink /etc/nginx/sites-enabled/default)" = /etc/nginx/sites-available/default ]; then
    sudo unlink /etc/nginx/sites-enabled/default
fi
sudo nginx -t && sudo systemctl reload nginx
```

Для трёх БД проверяется готовность PostgreSQL по TCP, для брокера проверяются порты. Gateway запускается после готовности сервисов. Файл .env содержит независимые случайные пароли и два секрета JWT. Сохраняйте его с правами 600 при повторном запуске на существующих томах.

## Показ на защите

1. Открыть /docs/public/ с внешнего компьютера. Показать операции регистрации и работы с рецептами. Адрес сервера в OpenAPI относительный, поэтому Swagger отправляет запросы на тот же сайт.
2. Выполнить на Mac (нужны Python 3 и curl):

```sh
curl -i http://90.156.214.237/health
python3 check_public.py http://90.156.214.237
```

Первая команда должна вернуть 200 и JSON Gateway. Скрипт проверяет Swagger и закрытый внутренний маршрут, регистрирует отдельного тестового пользователя, входит, создаёт и читает рецепт, ставит лайк и удаляет этот тестовый рецепт. После удаления чтение должно вернуть 404. Пароли и JWT в вывод не попадают.

3. На сервере из ~/itmo-lab4 показать состояние восьми контейнеров и журнал Nginx:

```sh
sudo docker compose ps
sudo tail -15 /var/log/nginx/recipes.access.log
sudo ss -lnt
```

4. Если Nginx вернул 502, проверить связь с Gateway и посмотреть журнал ошибки:

```sh
curl -i http://127.0.0.1:8000/health
sudo tail -30 /var/log/nginx/recipes.error.log
sudo docker compose logs --tail=30 api-gateway
```

Если на Mac VPN мешает доступу к стенду, для проверки через Wi-Fi можно выполнить LAB_INTERFACE=en0 python3 check_public.py http://90.156.214.237.

Если /health отвечает, а регистрация не проходит, посмотреть состояние auth-service и auth-db. Gateway обслуживает свой /health самостоятельно. Полный сценарий дополнительно проверяет три сервиса и их базы.
