# Запуск локально

Нужен только Docker с Compose v2. Node.js ставить не обязательно, всё собирается в контейнерах.

## Пять команд

```bash
cd labs/lab4
cat > .env <<EOF
DB_PASS=придумайте-пароль
JWT_SECRET=длинная-случайная-строка
EOF
docker compose up -d --build
docker compose exec -T postgres psql -U postgres -d restaurant_db < ../../homeworks/hw9/seed.sql
curl http://localhost:3000/health
```

Без `.env` compose сразу остановится с сообщением `задайте DB_PASS в .env`. Так задумано: пароля по умолчанию нет.

`seed.sql` заливает три ресторана, кухни, столики и меню. Запускать его нужно после первого старта, когда TypeORM уже создал таблицы.

## Что открыть

| Адрес | Что там |
|---|---|
| `http://localhost:3000/api-docs` | Swagger UI, справа вверху выбор сервиса |
| `http://localhost:3000/api-docs/auth.json` | спецификация в JSON, такие же есть для `restaurant` и `booking` |
| `http://localhost:3000/health` | шлюз жив |

Сервисы наружу не проброшены, только шлюз и только на `127.0.0.1`. Чтобы постучаться в сервис напрямую:

```bash
docker compose exec gateway wget -qO- http://booking:8003/health
```

## Документация

Сайт собирается из `homeworks/hw9`. Спецификации лежат рядом с кодом шлюза, перед сборкой их копируем:

```bash
cd homeworks/hw9
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp ../../labs/lab4/api-gateway/openapi/*.yaml docs/api/
mkdocs serve
```

Проверка перед пушем: `mkdocs build --strict`. Любая битая ссылка роняет сборку.

Спецификации проверяются линтером:

```bash
cd labs/lab4/api-gateway/openapi
npx @redocly/cli@2.89.0 lint
```

## Остановить и почистить

```bash
docker compose down        # контейнеры
docker compose down -v     # вместе с данными
```
