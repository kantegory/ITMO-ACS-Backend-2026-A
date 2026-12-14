# Сервисы Rent

Клиент обращается по HTTP к gateway. Сам gateway собирает историю профиля и объекты владельца со сделками. Остальные маршруты он передаёт в auth, catalog, deals или messaging. На ВМ ЛР7 перед gateway работает Nginx. В локальном Compose можно обращаться напрямую к порту 3000.

```mermaid
flowchart LR
  Client[Клиент Rent] --> Gateway[Gateway]
  Gateway --> Auth[Auth]
  Gateway --> Catalog[Catalog]
  Gateway --> Deals[Deals]
  Gateway --> Messaging[Messaging]
  Auth --> AuthDB[(auth_db)]
  Catalog --> CatalogDB[(catalog_db)]
  Deals --> DealsDB[(deals_db)]
  Messaging --> MessagingDB[(messaging_db)]
  Deals --> Queue[Очередь rent.deal.events]
  Queue --> Messaging
```

| Сервис | За что отвечает | Порт в Compose |
| --- | --- | ---: |
| gateway | Публичный вход и агрегированные запросы профиля | 3000 |
| auth | Учётные записи, профиль и выдача токенов | 3001 |
| catalog | Жильё, типы, фотографии и условия | 3002 |
| deals | Заявки и переходы между статусами аренды | 3003 |
| messaging | Переписка и уведомления о сделках | 3004 |

Когда арендатор подаёт заявку, deals по HTTP запрашивает у catalog сведения об объявлении. Затем он сохраняет заявку и пытается отправить событие в RabbitMQ. Messaging получает его отдельно и записывает уведомление. Поэтому ответ о созданной сделке может прийти раньше уведомления.

[Внутренние HTTP-вызовы](api/internal.md) · [Хранение данных](database.md)