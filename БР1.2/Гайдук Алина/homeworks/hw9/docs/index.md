# RecipeHub

RecipeHub — приложение для обмена рецептами. Пользователи могут публиковать рецепты и посты, оставлять комментарии и сохранять понравившиеся блюда.

Приложение написано на Go. Для хранения данных используется PostgreSQL, для обмена событиями — RabbitMQ.

## Локальный запуск

1. Установите Docker с Docker Compose.
2. Откройте каталог `БР1.2/Гайдук Алина/labs/lab3`.
3. Если файла `.env` ещё нет, скопируйте `.env.example` под именем `.env`.
4. Запустите приложение.

```bash
docker compose up -d --build --wait
```

Откройте [localhost:8080/healthz](http://localhost:8080/healthz). Ожидаемый ответ Gateway выглядит так.

```json
{"service": "gateway", "status": "ok"}
```

Запросы можно выполнить в [Swagger UI](http://localhost:8080/api-docs) или через [Postman](postman.md).

Для остановки приложения выполните `docker compose down`.
