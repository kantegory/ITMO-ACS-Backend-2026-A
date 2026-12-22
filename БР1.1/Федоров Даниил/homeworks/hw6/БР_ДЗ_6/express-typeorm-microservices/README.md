# ЛР4. Развёртывание сервиса поиска работы в VK Cloud

ВМ `backend-lr4` работает на Ubuntu 24.04 LTS. На ней установлены Docker, Compose и Nginx. Группа безопасности `ssh+www` разрешает вход на TCP-порты 22, 80 и 443. В этой конфигурации Nginx обслуживает HTTP на порту 80. Для демонстрации по HTTP используйте вымышленные данные.

## Как проходит запрос

Клиент обращается по публичному IPv4 к Nginx. Директива `proxy_pass` передаёт запрос на один из портов локального интерфейса ВМ. Docker перенаправляет его в контейнер. Например, запрос `GET /api/v1/reference/skills` проходит через `127.0.0.1:8102` в порт 8002 контейнера `reference-service`. Сервис читает справочник из `reference_db` и возвращает JSON через Nginx.

| Сервис | Порт на 127.0.0.1 | Пример пути API | Swagger UI |
|---|---|---|---|
| Пользователи | 8101 | `/api/v1/auth/me` | `/docs/user/` |
| Справочники | 8102 | `/api/v1/reference/skills` | `/docs/reference/` |
| Вакансии | 8103 | `/api/v1/vacancies` | `/docs/vacancy/` |
| Отклики | 8104 | `/api/v1/vacancies/1/responses` | `/docs/response/` |

Сервисы связываются по именам в сети Compose. PostgreSQL хранит четыре базы в одном контейнере. RabbitMQ передаёт событие удаления вакансии в очередь `vacancy.deleted`. Данные PostgreSQL и RabbitMQ находятся в именованных томах. Служебные маршруты `/api/v1/internal/` доступны только внутри приложения.

## Подготовка чистой ВМ

На Mac подставьте внешний адрес ВМ и путь к ключу. Выполняйте команды из корня проекта.

```bash
SERVER=ubuntu@95.163.183.98
KEY=~/Downloads/backend-lr4-EkeWvKfV.pem
chmod 400 "$KEY"
ssh -i "$KEY" "$SERVER"
```

На ВМ установите зависимости и включите автозапуск.

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 docker-buildx nginx
sudo systemctl enable --now docker nginx
exit
```

На Mac передайте исходники и конфигурацию по SSH. Команда выбирает файлы проекта без локальных паролей и `node_modules`.

```bash
COPYFILE_DISABLE=1 tar --no-xattrs -czf - \
  compose.server.yaml docker/Dockerfile.production docker/init-databases.sql \
  nginx/backend-lr4.conf *_service/{package.json,package-lock.json,tsconfig.json,.dockerignore,src} \
  | ssh -i "$KEY" "$SERVER" 'mkdir -p ~/backend-lr4 && tar -xzf - -C ~/backend-lr4'
ssh -i "$KEY" "$SERVER"
```

## Запуск на ВМ

Сгенерируйте секреты один раз перед первым запуском. При повторном развёртывании используйте существующий `.env`, поскольку пароли уже сохранены в томах PostgreSQL и RabbitMQ.

```bash
cd ~/backend-lr4
if [ ! -e .env ]; then
  (umask 077
   for name in DB_PASSWORD RABBITMQ_PASSWORD JWT_SECRET_KEY INTERNAL_SERVICE_TOKEN; do
     echo "$name=$(openssl rand -hex 32)"
   done > .env)
fi
sudo docker compose -f compose.server.yaml config --quiet
sudo docker compose --parallel 1 -f compose.server.yaml build
sudo docker compose -f compose.server.yaml up -d --wait
```

На чистой ВМ замените ссылку на стандартный сайт Ubuntu ссылкой на конфигурацию ЛР4. Перед перезагрузкой Nginx проверьте синтаксис.

```bash
sudo install -m 644 nginx/backend-lr4.conf /etc/nginx/sites-available/backend-lr4
sudo ln -sfn /etc/nginx/sites-available/backend-lr4 /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

## Демонстрация и диагностика

На ВМ проверьте состояние сервисов, порты и настройки Nginx.

```bash
cd ~/backend-lr4
hostname
sudo docker --version
sudo docker compose version
nginx -v
sudo docker compose -f compose.server.yaml ps
sudo nginx -t
sudo systemctl is-active docker nginx
sudo ss -lnt
```

С Mac выполните запросы к публичному адресу. Ожидаемые коды по порядку — 200, 200, 401 для запроса без токена и 404 для внутреннего маршрута.

```bash
curl -i http://95.163.183.98/api/v1/reference/skills
curl -i http://95.163.183.98/api/v1/vacancies
curl -i http://95.163.183.98/api/v1/auth/me
curl -i http://95.163.183.98/api/v1/internal/employers/1
```

Для отчёта сохраните карточку ВМ, вывод версий и статусов, конфигурацию Nginx с результатом проверки и ответ API по внешнему адресу. При диагностике на ВМ используйте `sudo docker compose -f compose.server.yaml logs --tail 30` и `sudo tail /var/log/nginx/error.log`.
