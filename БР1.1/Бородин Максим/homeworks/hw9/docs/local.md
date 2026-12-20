# Локальный запуск

Нужны Docker и Compose v2. Из каталога `homeworks/hw9` перейдите в ЛР2.

```bash
cd ../../labs/lab2
docker compose up -d --build
docker compose ps -a
curl -i http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/restaurants
```

При первом запуске PostgreSQL создаёт три базы по `init/create_databases.sql`. Контейнеры `migrate-auth`, `migrate-restaurant` и `migrate-booking` должны завершиться с кодом 0. В пустом каталоге ответ будет `{"items":[],"total":0}`.

## Тестовые данные

На готовом стенде укажите `restaurantId` ресторана со столиком на двоих в [Postman](api.md). Для нового локального стенда создайте отдельную тестовую учётную запись через `POST /register`. Пример ниже задаёт случайный пароль и показывает адрес только для локального теста.

```bash
export ADMIN_EMAIL="demo-$(date +%s)@example.test"
export ADMIN_PASSWORD="$(openssl rand -hex 16)"
curl -fsS http://127.0.0.1:8080/register -H 'Content-Type: application/json' \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}"
```

Регистрация всегда выдаёт роль `user`. На своей тестовой базе назначьте новой записи роль `admin`. Проверьте, что обновилась одна строка. Токен с новой ролью появится при следующем входе.

```bash
docker compose exec -T postgres psql -U postgres -d auth_db -v email="$ADMIN_EMAIL" <<'SQL'
UPDATE users SET role = 'admin' WHERE email = :'email';
SQL
```

В той же оболочке запустите полную коллекцию. Папка администратора создаст ресторан со столиком. Понадобится Node.js с npx.

```bash
cd ../../homeworks/hw9
npx newman run docs/postman/booking.postman_collection.json \
  -e docs/postman/local.postman_environment.json \
  --env-var adminEmail="$ADMIN_EMAIL" --env-var adminPassword="$ADMIN_PASSWORD"
```

## Остановка

Из `labs/lab2` выполните `docker compose down`. Данные PostgreSQL останутся в именованном томе.
