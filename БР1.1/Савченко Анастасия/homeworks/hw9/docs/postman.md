# Postman

Swagger хорош, чтобы посмотреть один эндпоинт. А когда нужно пройти путь пользователя целиком, удобнее коллекция: залогинился, нашёл, забронировал, отменил.

**Опубликованная документация:** [documenter.getpostman.com/view/60808176/2sBYPy1B8z](https://documenter.getpostman.com/view/60808176/2sBYPy1B8z)

Файлы в репозитории, `homeworks/hw9/postman`:

| Файл | Что это |
|---|---|
| `restaurant-booking.postman_collection.json` | коллекция: 29 запросов, 39 сохранённых примеров ответов |
| `local.postman_environment.json` | `baseUrl = http://localhost:3000` |
| `cloud.postman_environment.json` | `baseUrl = http://<ingress-ip>`, IP подставляется после развёртывания |

## Как устроена

```
Restaurant Booking API
├── Auth Service          5 запросов
├── Restaurant Service   10 запросов
├── Booking Service       7 запросов
└── E2E: от поиска до отмены брони   7 шагов
```

У коллекции, у каждой папки и у каждого запроса есть описание. Авторизация Bearer задана один раз на уровне коллекции и берёт `{{accessToken}}`. Публичным запросам вроде каталога выставлено `No Auth`, чтобы токен не уходил туда, где он не нужен.

## Скрипты

Токен руками не копируется. Post-response скрипт у запроса **Вход**:

```javascript
const body = pm.response.json();
pm.environment.set("accessToken", body.access_token);
pm.environment.set("refreshToken", body.refresh_token);
```

Так же сохраняются `reservation_id`, `review_id`, `dish_id`, поэтому «Отменить бронь» сразу знает, какую. В E2E первый шаг генерирует уникальный email:

```javascript
pm.environment.set("e2eEmail", `guest${Date.now()}@example.com`);
```

Без этого второй запуск сценария падал бы на регистрации с `400 EMAIL_TAKEN`. Узнала я это, разумеется, на втором запуске.

## Примеры ответов

Примеры сохранены с настоящих ответов локального стека, не выдуманы. У основных эндпоинтов есть и успех, и ошибки: `401` без токена, `404` для несуществующего ресторана, `409` при занятом столике, `400` при повторной регистрации. Токены в примерах замазаны.

## Прогон из консоли

```bash
cd homeworks/hw9/postman
npx newman@6.2.1 run restaurant-booking.postman_collection.json \
  -e local.postman_environment.json --env-var password=ваш-пароль
```

На чистой базе после `seed.sql` все 29 запросов и 31 проверка проходят примерно за 4 секунды.

!!! note "Пароль"
    В окружениях `password` пустой и помечен как secret. В репозиторий он не попадает, задаётся
    в Postman или флагом `--env-var`.
