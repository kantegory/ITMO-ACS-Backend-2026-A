# Postman

Коллекция `postman/rental.postman_collection.json` (формат v2.1) и окружения
`postman/local.postman_environment.json`, `postman/cloud.postman_environment.json`.

## Структура коллекции

| Папка | Содержимое |
|---|---|
| **Auth** | регистрация, вход (сохраняет токен), профиль |
| **Properties** | поиск с фильтрами, карточка, создание, изменение, мои объявления |
| **Favorites** | добавить, список, удалить |
| **Bookings** | создать, мои бронирования, бронирования моих объектов, смена статуса |
| **Chats** | создать чат, отправить и получить сообщения |
| **E2E: бронирование** | сквозной сценарий: регистрация → вход → поиск → карточка → бронирование → чат с владельцем |

## Переменные и скрипты

| Переменная | Откуда |
|---|---|
| `baseUrl` | окружение: `http://localhost:8080` (local) или `https://rental.localtest.me` (cloud/kind) |
| `accessToken` | Post-response скрипт запроса «Вход» сохраняет `access_token` |
| `propertyId`, `bookingId`, `chatId` | сохраняются скриптами после создания |
| `email`, `password` | генерируются Pre-request скриптом регистрации (`{{$timestamp}}`) |

Авторизация задана на уровне коллекции (`Bearer {{accessToken}}`), поэтому запросы не
дублируют заголовок. У каждого основного запроса сохранены **Examples** — реальные ответы
стенда, успешные и с ошибками (400, 401, 404, 409).

## Запуск из консоли

```bash
npx newman run postman/rental.postman_collection.json -e postman/local.postman_environment.json
```
