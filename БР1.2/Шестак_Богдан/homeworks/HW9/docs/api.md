# API и Postman

## OpenAPI и Swagger

- [Сохранённая публичная спецификация OpenAPI](assets/openapi.json).
- Swagger работающего Kubernetes-стенда: <http://localhost:8081/docs>.

Сохранённая спецификация является снимком API на момент экспорта.
Актуальная схема доступна через `/openapi.json` при открытом SSH-туннеле.

API Gateway объединяет модели и операции четырёх сервисов.
Внутренние операции `/internal/*` исключены из публичной документации.

| Путь | Назначение |
|---|---|
| GET /health | Доступность API Gateway |
| POST /auth/login | Вход пользователя |
| /auth, /users | Регистрация и работа с пользователем |
| /companies, /skills, /vacancies | Компании, навыки и вакансии |
| /resumes | Резюме |
| POST /vacancies/{id}/apply | Создание отклика |
| /applications | Операции с откликами |

Полные методы, параметры, обязательные поля и модели ответов описаны
в OpenAPI. Например, создание компании принимает параметры запроса,
а вход — JSON-тело; не все POST-запросы принимают JSON.

## Авторизация

Тело запроса входа:

```json
{
  "email": "{{applicant_email}}",
  "password": "{{applicant_password}}"
}
```

В успешном ответе токен расположен в `tokens.access_token`.
Для защищённых запросов передаётся `Authorization: Bearer <access_token>`.
В Postman выберите Bearer Token и укажите только `{{applicant_token}}`
или `{{employer_token}}` — без повторного префикса Bearer.

## Коллекция Postman

Экспорт коллекции находится рядом с исходниками сайта:
`HW9/postman/Job Search.postman_collection.json`.
Он не публикуется автоматически в статической сборке сайта.
В Postman импортируйте этот файл и создайте окружение `Job Search Local`.

| Переменная | Значение / назначение |
|---|---|
| baseUrl | http://localhost:8081 |
| applicant_email, applicant_password | Локальные учётные данные соискателя |
| employer_email, employer_password | Локальные учётные данные работодателя |
| applicant_token, employer_token | Автоматически сохраняемые токены |
| company_id, vacancy_id, resume_id | Идентификаторы используемых объектов |

Задайте baseUrl в окружении. Если переменная есть также у коллекции,
значение активного окружения имеет приоритет.
Реальные пароли и токены не экспортируйте и не показывайте на скриншотах.

Пример скрипта Postman After response для входа соискателя:

```javascript
pm.test("Вход выполнен успешно", function () {
    pm.response.to.have.status(200);
});
pm.environment.unset("applicant_token");
if (pm.response.code === 200) {
    const token = pm.response.json().tokens?.access_token;
    pm.test("Получен access_token", function () {
        pm.expect(token).to.be.a("string").and.not.empty;
    });
    if (token) pm.environment.set("applicant_token", token);
}
```

Для входа работодателя используйте `employer_token`.

## Ошибки

| Код | Пример и действие |
|---|---|
| 401 | Invalid token: повторить вход, проверить переменную и заголовок |
| 403 | Проверить роль и наличие авторизации согласно операции |
| 409 | You already have a company: использовать существующую компанию |
| 422 | Проверить типы, обязательные поля и подстановку переменных |

`{{applicant_email}}`, отправленный буквально, не является корректным email.
Не меняйте тест успешного создания на принятие ошибки 409:
сохраните такой ответ как отдельный отрицательный пример.
