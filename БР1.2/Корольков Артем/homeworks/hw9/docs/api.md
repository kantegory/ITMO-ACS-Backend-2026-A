# API и Postman

Запросы идут через API Gateway. Для просмотра профиля и операций с бронями передавай JWT из ответа `/auth/login` в заголовке `Authorization: Bearer <token>`.

Ошибки API возвращаются в JSON с полем `error`. Например, `GET /users/me` без JWT возвращает `401`.

- [Swagger с выполнением запросов](http://31.77.174.56/api-docs/)
- [Скачать OpenAPI YAML](assets/openapi.yaml)
- [Скачать коллекцию Postman](assets/restaurant.postman_collection.json)
- [Окружение cloud](assets/cloud.postman_environment.json)
- [Окружение local](assets/local.postman_environment.json)
- [Веб-документация Postman](https://documenter.getpostman.com/view/54502043/2sBYPwZY5G)

<swagger-ui src="./assets/openapi.yaml"/>