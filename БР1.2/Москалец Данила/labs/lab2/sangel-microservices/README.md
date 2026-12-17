# Sangel Microservices

Запустите Docker и выполните из каталога проекта.

```bash
docker compose up --build -d --wait
curl -fsS http://localhost:3000/health
```

[Swagger UI](http://localhost:3000/api-docs/) · [RabbitMQ](http://localhost:15672/) (`guest` / `guest`)

Для заполнения локального проекта тестовыми данными запустите `node scripts/seed.mjs` (Node.js 22+). Скрипт выведет данные для входа.

Для остановки выполните `docker compose down`.
