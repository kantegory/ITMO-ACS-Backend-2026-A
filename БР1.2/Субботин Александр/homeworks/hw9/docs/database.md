# Базы данных

У каждого сервиса своя БД PostgreSQL 16 (*database-per-service*). Связи между БД — только по
идентификаторам (например, `bookings.property_id`), без внешних ключей между сервисами:
согласованность обеспечивают вызовы gRPC и события RabbitMQ.

## user_db

```mermaid
erDiagram
  users {
    uuid id PK
    text email UK
    text phone UK
    text password_hash
    text full_name
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }
```

## property_db

```mermaid
erDiagram
  properties ||--o{ property_photos : "фото"
  properties ||--o{ property_amenities : ""
  amenities ||--o{ property_amenities : ""
  properties ||--o{ favorites : "в избранном"
  properties {
    uuid id PK
    uuid owner_id "user_db.users.id"
    text title
    text description
    text property_type "apartment | house | room"
    numeric price_per_night
    text currency "RUB"
    text city
    text address
    int rooms
    int beds
    int max_guests
    time check_in_time
    time check_out_time
    text rules
    text status "active"
  }
  property_photos {
    uuid id PK
    uuid property_id FK
    text url
    int position
  }
  amenities {
    uuid id PK
    text name UK
  }
  property_amenities {
    uuid property_id FK
    uuid amenity_id FK
  }
  favorites {
    uuid user_id "user_db.users.id"
    uuid property_id FK
  }
```

## booking_db

```mermaid
erDiagram
  bookings ||--o| reviews : "отзыв"
  bookings ||--o{ payments : "платежи"
  bookings {
    uuid id PK
    uuid property_id "property_db.properties.id"
    uuid tenant_id "user_db.users.id"
    date start_date
    date end_date
    int guests_count
    numeric price_total
    text status "pending | approved | rejected | cancelled | completed"
  }
  reviews {
    uuid id PK
    uuid booking_id FK, UK
    uuid property_id
    uuid author_id
    int rating "1..5"
    text text
  }
  payments {
    uuid id PK
    uuid booking_id FK
    numeric amount
    text currency
    text status
  }
```

## chat_db

```mermaid
erDiagram
  chats ||--o{ chat_participants : "участники"
  chats ||--o{ messages : "сообщения"
  chats {
    uuid id PK
    uuid property_id
    uuid booking_id
  }
  chat_participants {
    uuid chat_id FK
    uuid user_id
  }
  messages {
    uuid id PK
    uuid chat_id FK
    uuid sender_id
    text text
    boolean is_read
  }
```
