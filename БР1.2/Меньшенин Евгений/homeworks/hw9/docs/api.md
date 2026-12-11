# API и контрактные проверки

Публичный адрес локального запуска: `http://127.0.0.1:8080`. Swagger UI приложения: `/swagger`. JWT передаётся в `Authorization: Bearer TOKEN`. Gateway проверяет JWT и сам устанавливает X-User-Id и X-User-Role для внутренних сервисов.

| Маршрут | Назначение | Доступ |
| --- | --- | --- |
| POST /api/users/register | Регистрация | Публичный |
| POST /api/auth/login | Получение accessToken | Публичный |
| GET /api/users/me | Текущий пользователь | JWT |
| GET /api/restaurants | Каталог, фильтры, пагинация | Публичный |
| GET /api/restaurants/{id} | Ресторан, меню, отзывы | Публичный |
| GET /api/tables?restaurantId=ID | Столики и доступность | Публичный |
| POST /api/bookings | Создать бронирование | JWT |
| DELETE /api/bookings/{id} | Отменить бронирование | JWT владельца |
| GET /api/reviews/restaurant/{id} | Отзывы | Публичный |
| GET /health | Доступность процесса | Публичный |
| GET /metrics | Метрики Prometheus | Только внутренний сбор рекомендуется |

Полные схемы: [public OpenAPI](assets/public-api.yaml), [internal OpenAPI](assets/internal-api.yaml), [Swagger UI в документации](swagger.html). Источник истины — `labs/lab2/openapi`; `sync_docs.py` переносит контракты в сайт. Внутренние endpoints `/internal/*` требуют отдельный SERVICE_TOKEN и доступны только в кластере.

Типовые ошибки: 400 — некорректные данные или неверный login; 401 — отсутствует JWT/service token; 403 — чужой ресурс или недостаточно прав; 404 — сущность не найдена; 409 — email или временной слот занят; 500 — ошибка сервиса. При timeout или ошибке зависимости во время lookup возвращается 503 с code=DEPENDENCY_UNAVAILABLE и message. Такая ошибка не означает отсутствие пользователя, столика или ресторана. Ответ legacy API обычно содержит message; internal API — code и message.

## Postman

Импортировать [коллекцию](assets/postman.json), задать baseUrl. Коллекция создаёт уникального пользователя, ресторан и столик, проходит бронирование и отзывы, проверяет 401 для анонимного запроса и удаляет созданные сущности. Не прерывать прогон без очистки тестовых данных.

```bash
newman run homeworks/hw9/restaurant-cloud.postman_collection.json \
  --env-var baseUrl=http://127.0.0.1:8080 --reporters cli
```

Raw Newman JSON содержит тела запросов и ответов, включая пароль fixture и JWT. В CI сохраняются только CLI assertions и очищенный k6 summary; raw Newman JSON не публикуется.

Внешний API существующего учебного приложения допускает передачу role при регистрации; каталог пользователей требует admin. Перед production необходимо запретить самоназначение привилегированных ролей, ограничить CORS и проверить конкурентное резервирование. Эти ограничения важны при оценке готовности приложения, а не только инфраструктуры.
