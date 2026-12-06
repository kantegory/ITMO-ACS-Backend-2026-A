# API и Postman

| Сервис | Контракт | Swagger на учебном стенде |
| --- | --- | --- |
| auth | [OpenAPI](openapi/auth.json) | [Swagger](http://127.0.0.1:18087/auth/docs/) |
| profile | [OpenAPI](openapi/profile.json) | [Swagger](http://127.0.0.1:18087/profile/docs/) |
| resume | [OpenAPI](openapi/resume.json) | [Swagger](http://127.0.0.1:18087/resume/docs/) |
| vacancy | [OpenAPI](openapi/vacancy.json) | [Swagger](http://127.0.0.1:18087/vacancy/docs/) |
| application | [OpenAPI](openapi/application.json) | [Swagger](http://127.0.0.1:18087/application/docs/) |
| reference | [OpenAPI](openapi/reference.json) | [Swagger](http://127.0.0.1:18087/reference/docs/) |

В Postman импортируй [коллекцию](Postman.collection.json) и [окружение Kubernetes](Postman.Kubernetes.environment.json). Для стенда Compose есть [отдельное окружение](Postman.Compose.environment.json). В учебном сценарии заполни demo_email и demo_password локально, запусти регистрацию, затем вход. Postman сохранит access_token из ответа. Для закрытых запросов передавай его через заголовок Authorization: Bearer {{access_token}}.
