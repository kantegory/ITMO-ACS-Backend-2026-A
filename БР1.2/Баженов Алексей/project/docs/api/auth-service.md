# Auth User Service

Сервис аутентификации и управления пользователями. Порт `8001`, БД `auth_user_db`.
Swagger UI: `http://82.179.250.71:82/api/auth/docs/` (или локально `http://localhost:8001/docs/`).

<swagger-ui src="./specs/auth-user-service.openapi.json"/>

## Эндпоинты

| Метод | Путь | Auth | Описание |
|---|---|---|---|
| POST | `/api/auth/login` | — | Вход, возвращает `accessToken` (JWT, `JWT_ACCESS_TOKEN_LIFETIME`) |
| POST | `/api/users` | JWT | Создать пользователя (пароль хэшируется bcrypt в subscriber) |
| GET | `/api/users` | JWT | Список пользователей |
| GET | `/api/users/me` | JWT | Профиль текущего пользователя (`id` из JWT) |
| GET | `/api/users/:id` | JWT | Пользователь по id |
| PATCH | `/api/users/:id` | JWT | Обновить пользователя |
| GET | `/internal/v1/users/:userId/exists` | `X-Internal-Token` | Проверка существования пользователя (для reservation-service) |

## Пример

```bash
curl -X POST http://82.179.250.71:82/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"doctest@example.com","password":"secret123"}'
# {"accessToken":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."}
```
