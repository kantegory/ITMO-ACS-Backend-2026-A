# Хранение данных

Каждый сервис с состоянием использует собственную PostgreSQL. Gateway объединяет ответы по HTTP. Например, catalog хранит owner_id и получает данные владельца из auth.

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : "user_id"
  USERS ||--o{ PASSWORD_RESET_TOKENS : "user_id"
  PROPERTY_TYPES ||--o{ PROPERTIES : "type_id"
  PROPERTIES ||--o{ PHOTOS : "property_id"
  PROPERTIES ||--o{ RENTAL_CONDITIONS : "property_id"
```

Диаграмма показывает связи внутри auth_db и catalog_db. В deals_db и messaging_db ссылки на пользователя и жильё передаются в виде UUID между сервисами.

| База | Основные таблицы | Какие данные хранит |
| --- | --- | --- |
| auth_db | users, refresh_tokens, password_reset_tokens | Email, роль, хэш пароля, сроки действия токенов |
| catalog_db | property_types, properties, photos, rental_conditions | Тип жилья, описание, цена и видимость |
| deals_db | deals | Жильё, арендатор, даты, сумма и статус заявки |
| messaging_db | messages | Отправитель, получатель, содержание и отметка прочтения |

В учебной реализации таблицы создаёт TypeORM при запуске. Catalog добавляет базовые типы жилья. На стенде ЛР7 PostgreSQL использует отдельные PVC. При выпуске новой версии через Flux обновляются Deployment приложения, а базы продолжают работать со своими томами.