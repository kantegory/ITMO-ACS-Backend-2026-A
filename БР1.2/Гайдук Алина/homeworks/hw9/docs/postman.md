# Postman

[Документация Postman](https://documenter.getpostman.com/view/54488671/2sBYPy3CFh) · [Коллекция в Postman](https://www.postman.com/alyatyan64-4898013/recipehub-api-9/collection/54488671-e162dc61-3e85-494e-abfc-0c956b20edf9)

## Файлы

- [Коллекция RecipeHub](postman/RecipeHub.postman_collection.json){ download }
- [Локальное окружение](postman/local.postman_environment.json){ download }
- [Облачное окружение](postman/cloud.postman_environment.json){ download }

## Запуск

1. [Запустите приложение](index.md) и импортируйте коллекцию и локальное окружение в Postman.
2. Выберите `RecipeHub · local`. Переменная `baseUrl` уже содержит `http://localhost:8080`.
3. В Collection Runner запустите папку `99. E2E` с первого запроса.

Сценарий регистрирует пользователя, создаёт рецепт, добавляет комментарий и лайк, затем проверяет список сохранённых рецептов. Токены и ID подставляются автоматически.

Для проверки в облаке выберите `RecipeHub · cloud` и укажите адрес Gateway в `baseUrl` без `/api/v1`. Запускайте коллекцию на тестовом стенде, так как она создаёт и удаляет данные.
