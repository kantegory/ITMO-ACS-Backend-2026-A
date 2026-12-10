# Базы данных

Один сервер PostgreSQL 17, три базы. Локально их создаёт `labs/lab4/db/init.sql`, в облаке это Managed PostgreSQL от Terraform. Таблицы создаёт TypeORM при старте (`synchronize: true`), миграций пока нет.

Связи между базами логические: `bookings.user_id` указывает на пользователя из `auth_db`, но внешнего ключа нет и быть не может, это другая база.

=== "auth_db"

    ```mermaid
    erDiagram
        users {
            int user_id PK
            varchar email UK
            varchar password "bcrypt"
            varchar name
            varchar phone_num
            timestamp created_at
            timestamp updated_at
        }
    ```

=== "restaurant_db"

    ```mermaid
    erDiagram
        restaurants ||--o{ restaurant_cuisines : ""
        cuisines ||--o{ restaurant_cuisines : ""
        restaurants ||--o{ tables : ""
        restaurants ||--o{ menu_items : ""
        restaurants ||--o{ restaurant_photos : ""
        restaurants {
            int restaurant_id PK
            varchar name
            text info
            varchar city_name
            varchar street_address
            varchar price_tier "low / mid / high"
            decimal latitude
            decimal longitude
        }
        cuisines {
            int cuisine_id PK
            varchar cuisine_name UK
        }
        restaurant_cuisines {
            int restaurant_id PK
            int cuisine_id PK
        }
        tables {
            int table_id PK
            int restaurant_id FK
            varchar table_num
            int capacity
            boolean is_available
            varchar area
        }
        menu_items {
            int menu_item_id PK
            int restaurant_id FK
            varchar item_name
            decimal cost
            varchar category_type
            boolean in_stock
        }
        restaurant_photos {
            int photo_id PK
            int restaurant_id FK
            varchar photo_url
            int display_order "0 = главное фото"
            varchar alt_text
        }
    ```

=== "booking_db"

    ```mermaid
    erDiagram
        bookings {
            int booking_id PK
            int user_id "из auth_db"
            int restaurant_id "из restaurant_db"
            int table_id "из restaurant_db"
            date date
            time reservation_start
            time reservation_end
            int party_size
            varchar state "pending / confirmed / cancelled"
            text notes
        }
        reviews {
            int review_id PK
            int user_id "из auth_db"
            int restaurant_id "из restaurant_db"
            int score "1..5"
            text comment
            timestamp edited_at
        }
    ```

## Имена в API и в таблицах

API говорит на языке предметной области, таблицы иногда нет. Чтобы не путаться:

| В API | В таблице |
|---|---|
| `reservation_id` | `bookings.booking_id` |
| `reservation_date` | `bookings.date` |
| `guest_count` | `bookings.party_size` |
| `status` | `bookings.state` |
| `dish_id`, `dish_name`, `price` | `menu_items.menu_item_id`, `item_name`, `cost` |
| `is_main` у фото | `display_order = 0` |
