# Запуск на Mac

Нужны Docker с Compose и Node.js 22. Команды выполняются из корня репозитория после установки Swagger в workspace gateway.

```bash
STUDENT='БР1.2/Губанов Егор'
HW9="$STUDENT/homeworks/hw9"
LAB3="$STUDENT/labs/lab3"

docker compose -p rent-docs \
  -f "$LAB3/docker-compose.yml" \
  -f "$HW9/compose.docs.yaml" \
  up -d --build --wait --wait-timeout 180

curl -fsS http://127.0.0.1:3000/api/v1/property-types/
```

Откройте http://127.0.0.1:3000/api-docs/ для проверки через Swagger или выберите **Rent — local** в [Postman](api/index.md). Если порт 3000 занят, проверьте docker ps и завершите свой предыдущий локальный запуск.

| Переменные | Назначение |
| --- | --- |
| AUTH_URL, CATALOG_URL, DEALS_URL, MESSAGING_URL | Адреса сервисов. В Compose используются имена контейнеров в общей сети |
| JWT_SECRET | Подпись токенов. Значение совпадает у сервисов, проверяющих JWT |
| INTERNAL_KEY | Ключ внутренних HTTP-вызовов |
| Параметры DB_HOST, DB_PORT, DB_USER, DB_PASS и DB_NAME с префиксом сервиса | Подключение соответствующего сервиса к PostgreSQL |
| RABBITMQ_URL | Подключение deals и messaging к RabbitMQ |

Для просмотра портала локально:

```bash
python3.12 -m venv "$HW9/.venv"
"$HW9/.venv/bin/python" -m pip install -r "$HW9/requirements-docs.txt"
"$HW9/.venv/bin/python" -m mkdocs serve -f "$HW9/mkdocs.yml"
```

Портал откроется на http://127.0.0.1:8000/. Для остановки контейнеров повторите команду Docker Compose, заменив up и его параметры на down. Данные в томах сохранятся для следующего запуска.