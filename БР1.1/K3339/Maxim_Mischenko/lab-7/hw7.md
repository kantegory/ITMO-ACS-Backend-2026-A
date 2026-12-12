Санкт-Петербургский национальный исследовательский университет ИТМО  
Дисциплина «Бэк-энд разработка»

# Отчёт по ДЗ7. Технический дизайн облачной инфраструктуры

Выполнил Максим Мищенко, группа K3339  
Проверил Добряков Д. И.

Санкт-Петербург, 2026

## Задача

Спроектировать облачную инфраструктуру микросервисного приложения бронирования ресторанов.

## Ход работы

Бэкенд приложения бронирования ресторанов размещается на одной ВМ с Debian 13 и K3s в namespace `apps`.

| Компонент | Ресурсы Kubernetes | Связи |
|---|---|---|
| Frontend | Deployment, Service `frontend:80` | Раздаёт Vue-приложение. Браузер отправляет запросы на `/api`. |
| Gateway | Deployment, Service `gateway:8080` | Направляет API-запросы в Auth, Catalog, Booking и Review. |
| Auth | Deployment, Service `auth-service:8001` | Использует базу `auth` в `auth-db`. |
| Catalog | Deployment, Service `catalog-service:8002` | Использует базу `catalog` в `app-db`, обращается к Booking, читает события RabbitMQ. |
| Booking | Deployment, Service `booking-service:8003` | Использует базу `booking` в `app-db`, обращается к Catalog. |
| Review | Deployment, Service `review-service:8004` | Использует базу `review` в `app-db`, обращается к Auth и Catalog, публикует события в RabbitMQ. |
| PostgreSQL | StatefulSet и Service для `auth-db:5432` и `app-db:5432`, два PVC по 5 ГиБ | Хранит данные сервисов. Начальные SQL-скрипты передаются через ConfigMap. |
| RabbitMQ | StatefulSet, Service `rabbitmq:5672`, PVC на 2 ГиБ | Передаёт события обновления рейтинга от Review к Catalog. |

Пароли и общий JWT-ключ Auth и Gateway хранятся в Kubernetes Secret. Сервисы обращаются друг к другу по внутренним DNS-именам. При пересоздании pod данные остаются на PVC. При отказе единственной ВМ весь стенд недоступен до её восстановления.

### Ingress

Браузер подключается к `http://IP_ВМ:80`. Traefik использует два Ingress в namespace `apps`:

- `backend` направляет префикс `/api` и точный путь `/ping` на `gateway:8080`.
- `frontend` направляет остальные запросы под `/` на `frontend:80`.

Сайт и API доступны по одному адресу. PostgreSQL, RabbitMQ и микросервисы используют внутренние Service.

## Вывод

Приложение размещается на одной ВМ с K3s. Traefik обеспечивает доступ к сайту и API по одному адресу, а PostgreSQL и RabbitMQ хранят данные на постоянных томах.
