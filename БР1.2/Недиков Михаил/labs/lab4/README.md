# ЛР4. Развёртывание приложения на удалённом сервере

Проект — сервис аренды недвижимости. Для развёртывания используются микросервисы и Dockerfile из [ЛР3](https://github.com/JusthackOne/ITMO-ACS-Backend-2026-A/tree/all-works/%D0%91%D0%A01.2/%D0%9D%D0%B5%D0%B4%D0%B8%D0%BA%D0%BE%D0%B2%20%D0%9C%D0%B8%D1%85%D0%B0%D0%B8%D0%BB/labs/lab3). В лабораторной работе сервер готовится вручную на Ubuntu 26.04 LTS.

[Отчёт по шаблону курса](%D0%9B%D0%A04_%D0%9D%D0%B5%D0%B4%D0%B8%D0%BA%D0%BE%D0%B2%20%D0%9C%D0%B8%D1%85%D0%B0%D0%B8%D0%BB_%D0%91%D0%A01.2.pdf) · [Swagger на учебной ВМ](http://89.169.149.19/docs/)

## Развёртывание

1. Установить Docker, Docker Compose и Nginx.

   ```bash
   sudo apt-get update
   sudo apt-get install -y docker.io docker-compose-v2 nginx
   ```

2. Скопировать содержимое `lab3` в отдельную папку на ВМ. Положить туда [серверный Compose-файл](docker-compose.server.yml) под именем `docker-compose.yml` и [скрипт настройки окружения](prepare-environment.sh).

   ```bash
   bash prepare-environment.sh .
   sudo docker compose config --quiet
   sudo docker compose up -d --build
   sudo docker compose ps
   ```

   Скрипт создаёт локальные файлы окружения для PostgreSQL, RabbitMQ и сервисов. Файлы с учётными данными остаются на сервере. Порты четырёх сервисов привязаны к `127.0.0.1`.

3. Указать публичный IP ВМ в `server_name` в [конфигурации Nginx](nginx.conf). Включить сайт и применить конфигурацию.

   ```bash
   sudo install -m 644 nginx.conf /etc/nginx/sites-available/rental-lab4
   sudo ln -sfn /etc/nginx/sites-available/rental-lab4 /etc/nginx/sites-enabled/rental-lab4
   sudo nginx -t
   sudo systemctl reload nginx
   ```

4. Проверить внешний адрес `http://<PUBLIC_IP>/`, Swagger по маршруту `/docs/` и список объектов аренды по маршруту `/api/properties`. Для `/api/users/me` без авторизации ожидается `401`, для `/api/internal/properties/1` — `404`.
