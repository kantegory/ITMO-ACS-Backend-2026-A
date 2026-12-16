# Базы данных

У каждого сервиса своя база PostgreSQL. Таблицы создаются при запуске с помощью GORM.

| База | Основные таблицы |
| --- | --- |
| `recipehub_identity` | `users`, `refresh_tokens`, `follows` |
| `recipehub_catalog` | `ingredients`, `tags`, `dish_types`, `difficulties`, `measurement_units` |
| `recipehub_recipe` | `recipes`, `recipe_steps`, `recipe_ingredients`, `recipe_tags` |
| `recipehub_blog` | `posts`, `post_engagement_stats` |
| `recipehub_engagement` | `comments`, `recipe_likes`, `post_likes`, `saved_recipes`, `outbox_events` |

## Связи между данными

У рецепта один автор и несколько шагов приготовления. Пользователь может сохранить много рецептов. Один рецепт могут сохранить разные пользователи.

```mermaid
erDiagram
    users ||--o{ recipes : "пишет"
    users ||--o{ posts : "публикует"
    users ||--o{ saved_recipes : "сохраняет"
    recipes ||--o{ saved_recipes : "в подборках"
    recipes ||--o{ recipe_steps : "шаги"
    recipes ||--o{ recipe_ingredients : "состав"
    ingredients ||--o{ recipe_ingredients : "входит"
```

На схеме показаны логические связи. Например, в `recipes.author_id` хранится ID автора. За данными его профиля Recipe обращается к Identity по HTTP.
