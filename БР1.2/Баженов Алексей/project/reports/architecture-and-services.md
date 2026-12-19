# Архитектура приложения и сервисы

Общая теория по проекту: из чего состоит приложение Restaurant Booking, как
сервисы общаются между собой, как устроены Docker-образы, конфигурация и секреты.

Этот документ — база для всех остальных: без понимания этой части не защитить
ни настройку сервера, ни мониторинг, ни Kubernetes.

---

## 1. Что за проект

Микросервисное приложение для бронирования столиков в ресторанах. Пользователь
регистрируется, ищет рестораны, смотрит меню и фото, бронирует столик, оставляет
отзывы.

| Компонент | Внутренний порт | Зона ответственности | Своя БД |
|---|---|---|---|
| `gateway` | 8000 | единая точка входа, проверка JWT, проксирование | — |
| `auth-user-service` | 8001 | регистрация, логин, выдача JWT, профиль | `auth_user_db` |
| `restaurant-service` | 8002 | рестораны, меню, фото, столики | `restaurant_db` |
| `reservation-service` | 8003 | бронирования | `reservation_db` |
| `review-service` | 8004 | отзывы | `review_db` |
| RabbitMQ | 5672 / 15672 | события `restaurant.events` (fanout) | — |

Стек: Node.js + TypeScript, Express, `routing-controllers`, TypeORM, PostgreSQL 16,
RabbitMQ 3, Docker Compose. Gateway — отдельное приложение на Express
(`gateway/server.js`).

---

## 2. Почему микросервисы

Каждый сервис — отдельный процесс, свой `Dockerfile`, своя схема данных и свой
жизненный цикл деплоя. Принцип **database per service**: сервис не ходит в чужую
базу напрямую, только через API другого сервиса.

Плюсы: независимое масштабирование и деплой, изоляция отказов.
Минусы: распределённые транзакции, сложнее отладка, нужен gateway и брокер.

---

## 3. Как сервисы общаются

### 3.1 Синхронно — HTTP

Клиент обращается только к gateway. Gateway проверяет JWT и проксирует запрос
в нужный сервис по маршруту из `gateway/config.json`:

```json
{
  "routes": {
    "/api/auth":        "http://auth-user-service:8001",
    "/api/users":       "http://auth-user-service:8001",
    "/api/restaurants": "http://restaurant-service:8002",
    "/api/reservations":"http://reservation-service:8003",
    "/api/reviews":     "http://review-service:8004"
  }
}
```

Сервисы между собой тоже общаются по HTTP, адреса приходят из переменных
окружения:

```
AUTH_USER_SERVICE_URL   = http://auth-user-service:8001
RESTAURANT_SERVICE_URL  = http://restaurant-service:8002
```

Внутри Docker Compose и внутри Kubernetes эти имена резолвятся по DNS:
в Compose — имя сервиса из `docker-compose.yaml`, в Kubernetes — имя `Service`.

### 3.2 Асинхронно — RabbitMQ

Exchange `restaurant.events` типа `fanout`: сообщение копируется во все
подключённые очереди. restaurant-service публикует события, reservation-service
и review-service подписываются.

```
restaurant-service ──publish──► restaurant.events (fanout)
                                      │
                     ┌────────────────┴────────────────┐
                     ▼                                 ▼
            reservation-service                review-service
```

Зачем: развязать сервисы по времени. Если review-service недоступен, событие
не потеряет restaurant-service.

### 3.3 Служебные вызовы

Эндпоинты `/internal/v1/...` защищены общим секретом `INTERNAL_TOKEN`, а не JWT
пользователя. Клиент не должен иметь возможности их дёргать.

Пример: reservation-service проверяет доступность столика запросом
`GET /internal/v1/tables/:id/validate` в restaurant-service.

---

## 4. Авторизация

- **JWT access token** выдаёт auth-user-service после логина. Клиент присылает
  его в заголовке `Authorization: Bearer <token>`.
- **gateway** проверяет подпись токена ключом `JWT_SECRET_KEY` и прокидывает
  вниз заголовок `X-User-Id`.
- **`INTERNAL_TOKEN`** — отдельный секрет для служебных вызовов между сервисами.
- **`JWT_ACCESS_TOKEN_LIFETIME`** — время жизни токена в секундах (3600).

`JWT_SECRET_KEY` должен быть одинаковым у auth-user-service и gateway, иначе
gateway не сможет проверить выданный токен. В compose значение передаётся в оба
сервиса из одного ключа `.env`.

---

## 5. Docker и Docker Compose

### 5.1 Образ и слои

`Dockerfile` каждого сервиса устроен одинаково:

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install          # отдельный слой — кэшируется
COPY . .
RUN npm run build
EXPOSE 8001
CMD ["node", "dist/app.js"]
```

`COPY package*.json` идёт **до** `COPY . .`, чтобы `npm install` не
перезапускался при каждом изменении исходников.

### 5.2 Compose: ключевые механизмы

```yaml
services:
  auth-db:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: ${AUTH_DB_PASSWORD:?Задай AUTH_DB_PASSWORD в .env}
    volumes:
      - auth_db_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${AUTH_DB_USER:-auth_user} -d ${AUTH_DB_NAME:-auth_user_db}"]
      interval: 5s
      retries: 10

  auth-user-service:
    build: { context: ./services/auth-user-service }
    depends_on:
      auth-db: { condition: service_healthy }
    ports:
      - "127.0.0.1:${AUTH_USER_HOST_PORT:-8011}:8001"
    networks: [internal]
```

Что здесь важно понимать:

| Механизм | Зачем |
|---|---|
| `${VAR:-default}` | значение из `.env`, иначе дефолт |
| `${VAR:?сообщение}` | переменная обязательна, иначе Compose падает |
| `healthcheck` + `depends_on: condition: service_healthy` | сервис стартует только после готовности БД |
| `127.0.0.1:host:container` | порт виден только на машине, наружу — через nginx |
| именованный том | данные БД переживают `docker compose down` |
| `networks: internal` | все сервисы в одной bridge-сети, DNS по имени |

### 5.3 Порты: внутренние и хостовые

Это место путает чаще всего:

```
AUTH_USER_PORT       = 8001   # порт внутри контейнера (слушает приложение)
AUTH_USER_HOST_PORT  = 8001   # порт на хосте, куда Compose публикует
```

В `ports: "127.0.0.1:${AUTH_USER_HOST_PORT}:8001"` левая часть — хост, правая —
контейнер. В Kubernetes «хостовой» части нет: сервисы общаются внутри кластера
по внутреннему порту, наружу опубликован только gateway.

---

## 6. Конфигурация и секреты

### 6.1 Три файла переменных

| Файл | Назначение | В Git |
|---|---|---|
| `.env` | реальные секреты и порты на сервере | нет (`.gitignore`) |
| `.env.ci` | фиктивные значения для CI | да |
| `.env.example` | шаблон со списком ключей | да |

### 6.2 Обязательные переменные

Без них `docker compose up` упадёт:

```
AUTH_DB_PASSWORD
RESTAURANT_DB_PASSWORD
RESERVATION_DB_PASSWORD
REVIEW_DB_PASSWORD
JWT_SECRET_KEY
INTERNAL_TOKEN
RABBITMQ_PASS
```

Остальные (`*_PORT`, `*_DB_NAME`, `*_DB_USER`, `GRAFANA_PASSWORD`) имеют
дефолты в `docker-compose.yaml`.

### 6.3 Генерация `.env`

```bash
cd /opt/myproject/project
./scripts/init-env.sh
```

Скрипт создаёт `.env` со случайными секретами через `openssl rand -base64 32`
и ставит права `600`. Если `.env` уже есть — не перезаписывает.

Проверка прав:

```bash
stat -c '%U:%G %a %n' .env
# allah:allah 600 .env
```

### 6.4 Правило

`.env` **никогда** не коммитится, не печатается в отчёт и не отправляется в чат.
Ansible и Kubernetes тоже не создают его — секреты приходят отдельно.

---

## 7. Nginx как reverse proxy

Nginx принимает внешний трафик и проксирует на gateway:

```nginx
upstream backend { server 127.0.0.1:8010; keepalive 32; }

server {
    listen 82;
    location / {
        proxy_pass http://backend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Зачем: один внешний порт вместо пяти, TLS-терминация в одном месте, скрытие
внутренней топологии, возможность ограничить доступ к служебным путям.

Известное ограничение проекта: блок `location ~ ^/(auth|restaurant|reservation|review)/docs`
проксирует на `http://127.0.0.1` без порта (порт 80), поэтому Swagger через
nginx отдаёт 502. Это отдельная проблема, не связанная с gateway.

---

## 8. Структура сервиса

```
services/restaurant-service/
├── Dockerfile
├── package.json
├── tsconfig.json
└── src/
    ├── app.ts              # точка входа
    ├── config/
    │   ├── settings.ts     # чтение env с дефолтами
    │   └── data-source.ts  # TypeORM DataSource
    ├── controllers/        # HTTP-слой
    ├── models/             # сущности TypeORM
    ├── middlewares/        # auth, internal-auth
    ├── services/           # HTTP-клиенты к другим сервисам
    └── rabbitmq.ts         # publish/subscribe
```

Жизненный цикл `app.ts`:

1. `dataSource.initialize()` — подключение к БД;
2. `getRabbitChannel()` — подключение к RabbitMQ;
3. `server.listen()` — только после первых двух шагов.

Именно из-за шага 2 сервис не отвечает, пока RabbitMQ недоступен. В k8s это
приводит к `CrashLoopBackOff`, если брокер ещё не поднялся — лечится
`depends_on` в Compose и `readinessProbe` в Kubernetes.

---

## 9. Настройки сервиса (`settings.ts`)

```ts
class Settings {
    APP_PORT = parseInt(env.PORT || '8002');
    DB_HOST = env.DB_HOST || 'localhost';
    DB_PORT = parseInt(env.DB_PORT || '5432');
    DB_USER = env.DB_USER || 'restaurant_user';
    DB_PASSWORD = env.DB_PASSWORD || 'restaurant_password';
    DB_NAME = env.DB_NAME || 'restaurant_db';
    INTERNAL_TOKEN = env.INTERNAL_TOKEN || 'shared-internal-secret-token';
}
```

`localhost` здесь — только fallback для запуска без Docker. В контейнере
`DB_HOST` всегда приходит из `environment:` (`restaurant-db`, `auth-db` и т.д.),
поэтому значение в коде на работу не влияет.

---

## 10. Healthcheck

У каждого сервиса есть `HealthController` с эндпоинтом `/health`:

```ts
@Get('/health')
health() {
    return { status: 'ok', timestamp: new Date().toISOString() };
}
```

Скрипт `scripts/healthcheck.sh` проверяет пять сервисов:

- gateway — снаружи через `curl http://localhost:${GATEWAY_HOST_PORT:-8010}/`;
- остальные — **изнутри контейнера** через `docker compose exec` по внутренним
  портам 8001–8004.

Почему изнутри: так результат не зависит от того, какие порты опубликованы
на хосте.

`curl` вызывается без `-f`, поэтому ответ 404 тоже считается успехом — важно,
что сервис ответил вообще.

---

## 11. Известные особенности проекта

| Особенность | Что делать |
|---|---|
| RabbitMQ разрывает соединение | в `rabbitmq.ts` есть `on('error')`/`on('close')` и реконнект; без этого контейнер падал с `ECONNRESET` |
| Swagger через nginx отдаёт 502 | `proxy_pass http://127.0.0.1;` без порта в `app.conf.j2` |
| `dbs/postgres-data` в рабочем каталоге | локальные данные Postgres, не коммитятся |
| Порты `8001–8004` на хосте | только для Swagger, снаружи не нужны |

---

## См. также

- [Настройка сервера через Ansible](server-automation-settings.md)
- [Мониторинг и логи](monitoring-and-logs.md)
- [Развёртывание в Kubernetes](kubernetes-deployment.md)
- [CI/CD и автодеплой](ci-cd-autodeploy.md)
