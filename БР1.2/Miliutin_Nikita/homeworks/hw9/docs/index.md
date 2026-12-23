# Бронирование столиков

Gateway принимает HTTP-запросы и передаёт их сервисам. Auth отвечает за регистрацию и вход, Restaurants и Tables отдают каталог и столики. Reservations создаёт и отменяет брони. Notifications получает события о бронях через RabbitMQ и записывает уведомления в PostgreSQL. Каталог, пользователи и брони тоже хранятся в PostgreSQL.

## Как пользоваться API

Откройте каталог через `GET /api/restaurants` и посмотрите столики через `GET /api/restaurants/{id}/tables`.

Для бронирования зарегистрируйтесь, войдите и передайте полученный токен в заголовке `Authorization: Bearer <token>`. Отправьте `POST /api/reservations` с ID ресторана, ID столика, датой и числом гостей. Свои брони можно посмотреть через `GET /api/reservations/my`, отменить через `DELETE /api/reservations/{id}`.

На [публичном Swagger](https://48.102.201.44/docs) можно выполнить запросы к каталогу и `/health`. Для полного сценария откройте [локальный Swagger](http://127.0.0.1:13006/docs) после запуска Docker Compose из папки `cloud`.
