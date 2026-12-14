# Сервис бронирования с PostgreSQL

`cloud/` — отдельная версия приложения для будущего запуска в Kubernetes. В ней сохранены API Gateway, пять микросервисов, события через RabbitMQ и конфигурация мониторинга. Данные приложения теперь хранятся в PostgreSQL.

| Сервис | Данные |
| --- | --- |
| Auth | Пользователи, телефон и хеш пароля с солью |
| Restaurants | Каталог ресторанов и кухни |
| Tables | Столики, вместимость, привязка к ресторану |
| Reservations | Брони и их статусы. Для одного столика на одно время возможна только одна активная бронь |
| Notifications | Уведомления из RabbitMQ. Повторная доставка одного события не создаёт дубликат |
| Gateway | Перенаправляет HTTP-запросы и не подключается к базе |

## Запуск через Docker Compose

Из каталога `cloud/` создайте локальный `.env` со случайными паролями. Имена переменных также есть в `.env.example`.

```bash
umask 077
( set -C
  for key in POSTGRES_PASSWORD RABBITMQ_PASSWORD GRAFANA_ADMIN_PASSWORD; do
    printf '%s=%s\n' "$key" "$(openssl rand -hex 24)"
  done > .env
)
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:13006/health
```

Команда создания `.env` сохраняет уже существующий файл. Храните его локально. Gateway доступен по `http://127.0.0.1:13006`. PostgreSQL и RabbitMQ доступны внутри Docker сети. На первом запуске база создаёт таблицы и загружает два ресторана и три столика. Пользователя для проверки зарегистрируйте через API.

Мониторинг можно запустить командой `docker compose --profile monitoring up -d --build --wait`. Grafana доступна по `http://127.0.0.1:3008`, пользователь `admin`, пароль указан в `.env`. Профиль также запускает Prometheus, Node Exporter, Blackbox Exporter, Loki и Alloy. Node Exporter использует порт хоста `29100`. Alloy собирает логи контейнеров с меткой проекта `br-cloud`.

## Проверка сохранения данных

```bash
API=http://127.0.0.1:13006

curl -fsS "$API/api/restaurants"
curl -fsS "$API/api/restaurants/1/tables"

# Подставьте новый email при повторной регистрации.
curl -fsS "$API/api/auth/register" \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Тестовый пользователь","email":"cloud-test@example.com","password":"cloud-test-2026"}'

# Подставьте token из ответа регистрации.
TOKEN='user-1'
curl -fsS "$API/api/reservations" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"restaurant_id":1,"table_id":1,"reservation_datetime":"2030-07-01T18:00:00+03:00","guest_count":2}'

docker compose down
docker compose up -d --wait
curl -fsS "$API/api/users/me" -H "Authorization: Bearer $TOKEN"
curl -fsS "$API/api/reservations/my" -H "Authorization: Bearer $TOKEN"
curl -fsS "$API/api/notifications"

docker compose exec postgres psql -U restaurant -d restaurant_booking -c '\dt'
```

Время брони возвращается в UTC. Повторное бронирование на то же время и столик вернёт HTTP 409. Отмена освобождает время для новой брони. Уведомление появляется после обработки события RabbitMQ. Схема и начальные данные загружаются только при создании пустого тома `postgres-data`. Обычный `docker compose down` сохраняет том, а `docker compose down -v` удаляет его вместе с данными.

## Файлы для будущего развёртывания

| Путь | Назначение |
| --- | --- |
| `Dockerfile` | Общий образ Node.js. Команда запуска определяет микросервис |
| `docker-compose.yml` | Локальный запуск приложения, базы, брокера и мониторинга |
| `db/01-schema.sql` | Таблицы, связи и ограничения |
| `db/02-seed.sql` | Начальный каталог ресторанов и столиков |
| `src/common/db.ts` | Пул соединений PostgreSQL и проверка доступности базы |
| `monitoring/` | Настройки мониторинга для Docker Compose |

В Kubernetes те же SQL-файлы можно применить при первой инициализации PostgreSQL. Для каталога данных нужен PVC. Сервисы могут подключаться через `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` или через `DATABASE_URL`. Пароли и адреса с учётными данными передаются через Kubernetes Secret. Изменения схемы после первого запуска применяются отдельными миграциями.

Авторизация сохраняет учебный формат `user-<id>`. Он предсказуем, поэтому текущую версию следует использовать в закрытом учебном окружении. Запись брони и публикация события в RabbitMQ выполняются отдельными операциями, поэтому сбой между ними может оставить бронь без уведомления.
