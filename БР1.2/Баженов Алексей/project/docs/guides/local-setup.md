# Локальный запуск (Docker Compose)

## Требования

- Docker + Docker Compose
- Node.js 20+ (для разработки без Docker)

## Запуск

```bash
cd project
cp .env.example .env      # заполнить значения (секреты не в git)
docker compose up -d
docker compose ps
```

Сервисы:

| Сервис | Адрес |
|---|---|
| gateway | `http://localhost:8010` |
| auth-user-service (+ Swagger) | `http://localhost:8001/docs` |
| restaurant-service (+ Swagger) | `http://localhost:8002/docs` |
| reservation-service (+ Swagger) | `http://localhost:8003/docs` |
| review-service (+ Swagger) | `http://localhost:8004/docs` |
| RabbitMQ UI | `http://localhost:15672` |

Проверка:

```bash
curl http://localhost:8010/health
# {"status":"ok","service":"gateway","timestamp":"..."}
```

## Переменные окружения (основные)

| Переменная | Назначение |
|---|---|
| `JWT_SECRET_KEY`, `JWT_ACCESS_TOKEN_LIFETIME` | подпись и время жизни JWT |
| `INTERNAL_TOKEN` | защита `/internal/v1/...` |
| `AUTH_DB_NAME`, `AUTH_DB_USER`, `AUTH_DB_PASSWORD` | БД auth-user-service |
| `RESTAURANT_DB_*`, `RESERVATION_DB_*`, `REVIEW_DB_*` | БД остальных сервисов |
| `RABBITMQ_USER`, `RABBITMQ_PASS` | RabbitMQ |
| `*_HOST_PORT` | порты, публикуемые на localhost |

## Разработка без Docker

```bash
cd project/services/auth-user-service
npm install
npm run dev          # ts-node-dev, порт 8001
```

## Остановка

```bash
docker compose down        # без данных
docker compose down -v     # + удалить тома БД
```
