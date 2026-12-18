# Запуск и проверка API

## Postman

1. Импортируй `postman/Fitness_Platform.postman_collection.json` как
   Collection.
2. Импортируй `postman/Fitness_Platform.postman_environment.json` как
   Environment и выбери его.
3. Установи `baseUrl` в адрес Ingress, например
   `http://192.168.212.132`, и задай тестовый `testPassword` в выбранном
   Environment.
4. Запусти всю коллекцию через Collection Runner по порядку. Она создаёт
   тестового пользователя, затем связанные тренировку, назначение, запись
   прогресса и статью; идентификаторы сохраняются в collection variables.

Коллекция создаёт данные в тестовой базе. Не запускай её против production.

## Ручные запросы

```bash
curl -i http://192.168.212.132/workouts
curl -i http://192.168.212.132/blog/posts
```

Для полной последовательности запросов и примеров тел используй Postman.
Актуальные пути, схемы и коды ответов описаны в OpenAPI/Swagger.
