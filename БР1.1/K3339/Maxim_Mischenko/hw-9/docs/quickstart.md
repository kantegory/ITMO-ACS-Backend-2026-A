# Запуск и проверка

## Локальный API и документация

Из каталога студента выполните команды. Docker должен иметь доступ к образам, указанным в Compose.

```bash
cd lab-2
cp -n .env.example .env
docker compose up -d --build
curl -fsS http://localhost:8080/ping
cd ../hw-9
python3 -m pip install mkdocs
python3 -m mkdocs serve
```

Сайт доступен по адресу [http://127.0.0.1:8000](http://127.0.0.1:8000). Для статической сборки используйте `python3 -m mkdocs build --strict`. Swagger UI загружает свои файлы из CDN.

## Postman

Импортируйте `hw-9/postman/restaurants.postman_collection.json` и укажите `base_url` без завершающего слеша. Запустите всю коллекцию через Collection Runner на тестовом стенде с заполненным каталогом и свободными столиками. Первый запрос генерирует адрес тестового гостя и дату бронирования. Коллекция сохраняет JWT, выбирает ресторан и столик, создаёт бронирование, публикует отзыв и проверяет, что обе записи доступны при чтении.

CLI-прогон через Newman

```bash
npx newman run postman/restaurants.postman_collection.json \
  --env-var base_url=http://localhost:8080 --bail
```
