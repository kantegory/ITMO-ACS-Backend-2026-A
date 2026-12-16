# API

Базовый адрес для локального запуска — `http://localhost:8080/api/v1`. Для получения списка рецептов отправьте `GET /recipes`.

Для защищённых запросов войдите через `POST /auth/login` и передайте полученный `data.access_token` в заголовке `Authorization: Bearer <токен>`.

Выберите Gateway или отдельный сервис в списке ниже. Выполнить запросы можно в [локальном Swagger UI](http://localhost:8080/api-docs).

<swagger-ui src="./specs/openapi.yaml" name="Gateway" grouped/>

<swagger-ui src="./specs/services/identity.yaml" name="Identity" grouped/>

<swagger-ui src="./specs/services/catalog.yaml" name="Catalog" grouped/>

<swagger-ui src="./specs/services/recipe.yaml" name="Recipe" grouped/>

<swagger-ui src="./specs/services/blog.yaml" name="Blog" grouped/>

<swagger-ui src="./specs/services/engagement.yaml" name="Engagement" grouped/>
