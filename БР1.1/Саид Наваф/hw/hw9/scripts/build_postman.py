import json
import os
import sys
import uuid

SRC = sys.argv[1] if len(sys.argv) > 1 else "hw9/postman/responses.json"
OUT = sys.argv[2] if len(sys.argv) > 2 else "hw9/postman"

with open(SRC, encoding="utf-8") as handle:
    RECORDS = {r["key"]: r for r in json.load(handle)["records"]}

STATUS = {
    200: "OK",
    201: "Created",
    400: "Bad Request",
    401: "Unauthorized",
    403: "Forbidden",
    404: "Not Found",
    409: "Conflict",
    500: "Internal Server Error",
}

SPECIAL_AUTH = {
    "profile_401_bad_format": "Token abc",
    "profile_401_bad_token": "Bearer invalid.token.value",
}


def make_url(path):
    base, _, query = path.partition("?")
    url = {"raw": "{{baseUrl}}" + path, "host": ["{{baseUrl}}"], "path": [p for p in base.split("/") if p]}
    if query:
        url["query"] = [{"key": pair.split("=")[0], "value": pair.split("=")[1]} for pair in query.split("&")]
    return url


def make_headers(has_body, auth_header=None):
    headers = [{"key": "Accept", "value": "application/json"}]
    if has_body:
        headers.append({"key": "Content-Type", "value": "application/json"})
    if auth_header:
        headers.append({"key": "Authorization", "value": auth_header})
    return headers


def make_body(body):
    if body is None:
        return None
    text = body if isinstance(body, str) else json.dumps(body, ensure_ascii=False, indent=2)
    return {"mode": "raw", "raw": text, "options": {"raw": {"language": "json"}}}


def bearer(variable):
    return {"type": "bearer", "bearer": [{"key": "token", "value": "{{%s}}" % variable, "type": "string"}]}


def script(kind, lines):
    return {"listen": kind, "script": {"type": "text/javascript", "exec": lines}}


def example(key, title):
    record = RECORDS[key]
    is_json = "response_json" in record
    text = json.dumps(record["response_json"], ensure_ascii=False, indent=2) if is_json else record["response_text"]
    auth_header = SPECIAL_AUTH.get(key)
    if auth_header is None and record["role"]:
        auth_header = "Bearer {{%sToken}}" % record["role"]
    original = {
        "method": record["method"],
        "header": make_headers(record["request_body"] is not None, auth_header),
        "url": make_url(record["path"]),
    }
    if record["request_body"] is not None:
        original["body"] = make_body(record["request_body"])
    return {
        "name": "%d %s: %s" % (record["status"], STATUS[record["status"]], title),
        "originalRequest": original,
        "status": STATUS[record["status"]],
        "code": record["status"],
        "_postman_previewlanguage": "json" if is_json else "text",
        "header": [{"key": "Content-Type", "value": record["content_type"]}],
        "cookie": [],
        "body": text,
    }


def item(name, method, path, description, role=None, body=None, tests=None, pre=None, examples=None):
    request = {
        "method": method,
        "header": make_headers(body is not None),
        "url": make_url(path),
        "description": description,
        "auth": bearer(role + "Token") if role else {"type": "noauth"},
    }
    if body is not None:
        request["body"] = make_body(body)
    events = []
    if pre:
        events.append(script("prerequest", pre))
    if tests:
        events.append(script("test", tests))
    result = {"name": name, "request": request, "response": [example(k, t) for k, t in (examples or [])]}
    if events:
        result["event"] = events
    return result


def status_test(code):
    return ['pm.test("Статус ответа %d", function () {' % code, '    pm.response.to.have.status(%d);' % code, '});']


def folder(name, description, items):
    return {"name": name, "description": description, "item": items}


EMPLOYER = {"email": "docs-employer@example.com", "password": "StrongPass123"}
APPLICANT = {"email": "docs-applicant@example.com", "password": "StrongPass123"}

VACANCY_BODY = {
    "category_id": "{{categoryId}}",
    "title": "Backend-разработчик (Go)",
    "description": "Разработка REST API сервиса поиска работы",
    "requirements": "Go, PostgreSQL, Docker",
    "working_conditions": "Гибрид, ДМС",
    "salary_min": 200000,
    "salary_max": 300000,
    "experience_required": 3,
    "city": "Санкт-Петербург",
    "address": "Кронверкский пр., 49",
}
RESUME_BODY = {
    "desired_position": "Go-разработчик",
    "expected_salary": 250000,
    "experience": 3,
    "about": "Пишу backend-сервисы на Go и PostgreSQL",
}


def category_id_literal(text):
    return text.replace('"{{categoryId}}"', "{{categoryId}}")


def vacancy_body_item():
    raw = category_id_literal(json.dumps(VACANCY_BODY, ensure_ascii=False, indent=2))
    return raw


def with_raw_body(builder_item, raw):
    builder_item["request"]["body"] = {"mode": "raw", "raw": raw, "options": {"raw": {"language": "json"}}}
    return builder_item


auth_folder = folder(
    "Auth",
    "Регистрация и вход. Обе операции возвращают токен JWT (срок действия 24 часа). Ошибки этих методов возвращаются простым текстом.",
    [
        item(
            "Регистрация", "POST", "/api/v1/auth/register",
            "Создаёт пользователя; допустимые роли в поле `role`: `applicant` и `employer` (регистрация работодателя показана в сквозном сценарии). Адрес электронной почты содержит `{{$timestamp}}`, поэтому запрос можно повторять.",
            body={"email": "applicant-{{$timestamp}}@example.com", "password": "StrongPass123", "phone": "+79993334455", "role": "applicant"},
            tests=status_test(201) + [
                'pm.test("В ответе есть токен и пользователь", function () {',
                '    const body = pm.response.json();',
                '    pm.expect(body).to.have.property("token");',
                '    pm.expect(body).to.have.property("user");',
                '});',
            ],
            examples=[("register_201", "пользователь создан"), ("register_409", "пользователь уже существует"),
                      ("register_400_role", "недопустимая роль"), ("register_400_body", "некорректное тело")],
        ),
        item(
            "Вход (работодатель)", "POST", "/api/v1/auth/login",
            "Возвращает токен работодателя. Тестовый скрипт сохраняет его в переменную коллекции `employerToken`. Пользователь `docs-employer@example.com` должен существовать (создаётся скриптом `capture_responses.py` или через Swagger).",
            body=EMPLOYER,
            tests=status_test(200) + ['pm.collectionVariables.set("employerToken", pm.response.json().token);'],
            examples=[("login_200", "вход выполнен"), ("login_401", "неверный пароль"), ("login_400", "некорректное тело")],
        ),
        item(
            "Вход (соискатель)", "POST", "/api/v1/auth/login",
            "Возвращает токен соискателя. Тестовый скрипт сохраняет его в переменную коллекции `applicantToken`.",
            body=APPLICANT,
            tests=status_test(200) + ['pm.collectionVariables.set("applicantToken", pm.response.json().token);'],
            examples=[("setup_login_applicant", "вход выполнен")],
        ),
    ],
)

categories_folder = folder("Categories", "Справочник категорий вакансий (публичный).", [
    item(
        "Список категорий", "GET", "/api/v1/categories", "Возвращает все категории. Первая категория сохраняется в `categoryId`.",
        tests=status_test(200) + [
            'const categories = pm.response.json();',
            'pm.test("Ответ — непустой массив", function () {',
            '    pm.expect(categories).to.be.an("array");',
            '    pm.expect(categories.length).to.be.above(0);',
            '});',
            'pm.collectionVariables.set("categoryId", categories[0].id);',
        ],
        examples=[("categories_200", "список категорий")],
    ),
])

VACANCY_BODY_STATIC = dict(VACANCY_BODY, category_id=1)

vacancy_create = item(
    "Создание вакансии", "POST", "/api/v1/vacancies",
    "Доступно только роли `employer` (токен `employerToken`). Поля `title` и `description` обязательны. Созданная вакансия сохраняется в `vacancyId`.",
    role="employer", body=VACANCY_BODY_STATIC,
    tests=status_test(201) + ['pm.collectionVariables.set("vacancyId", pm.response.json().id);'],
    examples=[("vacancies_create_201", "вакансия создана"), ("vacancies_create_400", "не заполнены обязательные поля"),
              ("vacancies_create_400_body", "некорректное тело"), ("vacancies_create_401", "нет токена"),
              ("vacancies_create_403", "роль не подходит")],
)

vacancies_folder = folder("Vacancies", "Вакансии работодателей. Чтение публичное, создание только для роли `employer`.", [
    item(
        "Список вакансий", "GET", "/api/v1/vacancies?limit=5&offset=0",
        "Публичный список от новых к старым. Параметры `limit` (по умолчанию 20) и `offset` (по умолчанию 0); некорректные значения игнорируются.",
        tests=status_test(200) + ['pm.test("Ответ — массив", function () {', '    pm.expect(pm.response.json()).to.be.an("array");', '});'],
        examples=[("vacancies_list_200", "первые вакансии")],
    ),
    item(
        "Вакансия по идентификатору", "GET", "/api/v1/vacancies/{{vacancyId}}", "Возвращает вакансию по `id`.",
        tests=status_test(200),
        examples=[("vacancies_get_200", "вакансия найдена"), ("vacancies_get_400", "идентификатор не число"), ("vacancies_get_404", "вакансия не найдена")],
    ),
    vacancy_create,
])

resumes_folder = folder("Resumes", "Резюме соискателей. Чтение публичное, создание только для роли `applicant`.", [
    item(
        "Список резюме", "GET", "/api/v1/resumes?limit=5&offset=0",
        "Публичный список резюме (токен не требуется).",
        tests=status_test(200) + ['pm.test("Ответ — массив", function () {', '    pm.expect(pm.response.json()).to.be.an("array");', '});'],
        examples=[("resumes_list_200", "список резюме")],
    ),
    item(
        "Резюме по идентификатору", "GET", "/api/v1/resumes/{{resumeId}}", "Возвращает резюме по `id`.",
        tests=status_test(200),
        examples=[("resumes_get_200", "резюме найдено"), ("resumes_get_400", "идентификатор не число"), ("resumes_get_404", "резюме не найдено")],
    ),
    item(
        "Создание резюме", "POST", "/api/v1/resumes",
        "Доступно только роли `applicant` (токен `applicantToken`). Поле `desired_position` обязательно. Созданное резюме сохраняется в `resumeId`.",
        role="applicant", body=RESUME_BODY,
        tests=status_test(201) + ['pm.collectionVariables.set("resumeId", pm.response.json().id);'],
        examples=[("resumes_create_201", "резюме создано"), ("resumes_create_400", "не заполнена должность"),
                  ("resumes_create_400_body", "некорректное тело"), ("resumes_create_401", "нет токена"),
                  ("resumes_create_403", "роль не подходит")],
    ),
])

applications_folder = folder(
    "Applications",
    "Отклики на вакансии. Методы списков и смены статуса в текущей реализации являются заглушками.",
    [
        item(
            "Отклик на вакансию", "POST", "/api/v1/applications",
            "Доступно только роли `applicant`. Повторный отклик с тем же резюме на ту же вакансию не создаёт дубликат: запись обновляется, статус снова `pending`, возвращается 201 с прежним `id`. Несуществующая вакансия или резюме даёт 500 с текстом ошибки БД.",
            role="applicant", body={"vacancy_id": 1, "resume_id": 1},
            tests=status_test(201) + ['pm.collectionVariables.set("applicationId", pm.response.json().id);'],
            examples=[("applications_create_201", "отклик создан"), ("applications_create_duplicate", "повторный отклик, запись обновлена"),
                      ("applications_create_400_body", "некорректное тело"), ("applications_create_401", "нет токена"),
                      ("applications_create_403", "роль не подходит"), ("applications_create_missing_vacancy", "несуществующая вакансия")],
        ),
        item(
            "Мои отклики (заглушка)", "GET", "/api/v1/applications",
            "Заглушка: проверяет токен и всегда возвращает пустой массив.",
            role="applicant", tests=status_test(200),
            examples=[("applications_list_200", "всегда пустой массив")],
        ),
        item(
            "Отклики на вакансии работодателя (заглушка)", "GET", "/api/v1/employer/applications",
            "Заглушка: проверяет токен и всегда возвращает пустой массив.",
            role="employer", tests=status_test(200),
            examples=[("employer_applications_200", "всегда пустой массив")],
        ),
        item(
            "Изменение статуса отклика (заглушка)", "PATCH", "/api/v1/applications/{{applicationId}}/status",
            "Заглушка: не читает тело, не меняет статус и всегда возвращает `{\"status\":\"updated\"}`. Допустимые статусы в БД: `pending`, `reviewed`, `accepted`, `rejected`.",
            role="employer", body={"status": "accepted"}, tests=status_test(200),
            examples=[("applications_status_200", "фиксированный ответ заглушки"), ("applications_status_401", "нет токена")],
        ),
    ],
)

profile_folder = folder("Profile", "Профиль текущего пользователя по токену.", [
    item(
        "Профиль", "GET", "/api/v1/profile", "Возвращает данные пользователя из токена (токен `applicantToken`).",
        role="applicant", tests=status_test(200) + ['pm.test("Роль соискателя", function () {', '    pm.expect(pm.response.json().role).to.eql("applicant");', '});'],
        examples=[("profile_200", "профиль"), ("profile_401", "нет заголовка Authorization"),
                  ("profile_401_bad_format", "нет префикса Bearer"), ("profile_401_bad_token", "недействительный токен")],
    ),
])

e2e_vacancy = item(
    "6. Работодатель создаёт вакансию", "POST", "/api/v1/vacancies", "Токен работодателя из шага 3.",
    role="employer", body={"title": "x"},
    tests=status_test(201) + [
        'const vacancy = pm.response.json();',
        'pm.collectionVariables.set("vacancyId", vacancy.id);',
        'pm.test("Вакансия активна", function () {',
        '    pm.expect(vacancy.is_active).to.eql(true);',
        '});',
    ],
)
with_raw_body(e2e_vacancy, vacancy_body_item())

e2e_folder = folder(
    "Сквозной сценарий",
    "Полный путь: регистрация работодателя и соискателя, вход, категории, вакансия, резюме, отклик, проверка списков и профиля. Запускайте папку целиком (Run folder): переменные подставляются автоматически.",
    [
        item(
            "1. Регистрация работодателя", "POST", "/api/v1/auth/register", "Создаёт уникального работодателя.",
            body={"email": "{{e2eEmployerEmail}}", "password": "StrongPass123", "phone": "+79990000000", "role": "employer"},
            pre=['const stamp = Date.now();',
                 'pm.collectionVariables.set("e2eEmployerEmail", "e2e-employer-" + stamp + "@example.com");',
                 'pm.collectionVariables.set("e2eApplicantEmail", "e2e-applicant-" + stamp + "@example.com");'],
            tests=status_test(201),
        ),
        item(
            "2. Регистрация соискателя", "POST", "/api/v1/auth/register", "Создаёт уникального соискателя.",
            body={"email": "{{e2eApplicantEmail}}", "password": "StrongPass123", "phone": "+79991112233", "role": "applicant"},
            tests=status_test(201),
        ),
        item(
            "3. Вход работодателя", "POST", "/api/v1/auth/login", "Сохраняет `employerToken`.",
            body={"email": "{{e2eEmployerEmail}}", "password": "StrongPass123"},
            tests=status_test(200) + [
                'pm.test("Токен получен", function () {',
                '    pm.expect(pm.response.json().token).to.be.a("string");',
                '});',
                'pm.collectionVariables.set("employerToken", pm.response.json().token);',
            ],
        ),
        item(
            "4. Вход соискателя", "POST", "/api/v1/auth/login", "Сохраняет `applicantToken`.",
            body={"email": "{{e2eApplicantEmail}}", "password": "StrongPass123"},
            tests=status_test(200) + ['pm.collectionVariables.set("applicantToken", pm.response.json().token);'],
        ),
        item(
            "5. Категории", "GET", "/api/v1/categories", "Сохраняет `categoryId`.",
            tests=status_test(200) + ['pm.collectionVariables.set("categoryId", pm.response.json()[0].id);'],
        ),
        e2e_vacancy,
        item(
            "7. Соискатель создаёт резюме", "POST", "/api/v1/resumes", "Токен соискателя из шага 4.",
            role="applicant", body=RESUME_BODY,
            tests=status_test(201) + ['pm.collectionVariables.set("resumeId", pm.response.json().id);'],
        ),
        item(
            "8. Отклик на вакансию", "POST", "/api/v1/applications", "Создаёт отклик, статус `pending`.",
            role="applicant", body={"vacancy_id": "{{vacancyId}}", "resume_id": "{{resumeId}}"},
            tests=status_test(201) + [
                'const application = pm.response.json();',
                'pm.collectionVariables.set("applicationId", application.id);',
                'pm.test("Статус отклика pending", function () {',
                '    pm.expect(application.status).to.eql("pending");',
                '});',
            ],
        ),
        item(
            "9. Вакансия видна в списке", "GET", "/api/v1/vacancies?limit=5&offset=0", "Новая вакансия должна быть в начале списка.",
            tests=status_test(200) + [
                'pm.test("Созданная вакансия есть в списке", function () {',
                '    const ids = pm.response.json().map(function (v) { return v.id; });',
                '    pm.expect(ids).to.include(Number(pm.collectionVariables.get("vacancyId")));',
                '});',
            ],
        ),
        item(
            "10. Профиль соискателя", "GET", "/api/v1/profile", "Проверяет токен и роль.",
            role="applicant", tests=status_test(200) + [
                'pm.test("Роль соискателя", function () {',
                '    pm.expect(pm.response.json().role).to.eql("applicant");',
                '});',
            ],
        ),
        item(
            "11. Мои отклики (заглушка)", "GET", "/api/v1/applications", "Заглушка возвращает пустой массив.",
            role="applicant", tests=status_test(200) + [
                'pm.test("Ответ — массив", function () {',
                '    pm.expect(pm.response.json()).to.be.an("array");',
                '});',
            ],
        ),
        item(
            "12. Смена статуса (заглушка)", "PATCH", "/api/v1/applications/{{applicationId}}/status", "Заглушка отвечает фиксированным статусом.",
            role="employer", body={"status": "accepted"},
            tests=status_test(200) + [
                'pm.test("Фиксированный ответ заглушки", function () {',
                '    pm.expect(pm.response.json().status).to.eql("updated");',
                '});',
            ],
        ),
    ],
)

DESCRIPTION = (
    "Коллекция для REST API сервиса поиска работы (Go, PostgreSQL).\n\n"
    "**Как пользоваться**\n\n"
    "1. Выберите окружение (`Job Search: k3d` или `Job Search: local`), оно задаёт `baseUrl`.\n"
    "2. Для проверки всего API запустите папку «Сквозной сценарий» (Run folder): токены и идентификаторы подставятся сами.\n"
    "3. Остальные папки соответствуют группам методов. Методы входа сохраняют токены в `employerToken` и `applicantToken`.\n\n"
    "**Особенности реализации**\n\n"
    "- Токен передаётся в заголовке `Authorization: Bearer <token>`.\n"
    "- Единого формата ошибок нет: регистрация и вход возвращают простой текст, остальные методы возвращают текст с JSON вида `{\"error\":\"...\"}` и заголовком `Content-Type: text/plain`.\n"
    "- Методы `GET /applications`, `GET /employer/applications` и `PATCH /applications/{id}/status` являются заглушками.\n\n"
    "Примеры ответов (Examples) записаны с работающего приложения скриптом `capture_responses.py`; токены в них заменены на `<JWT>`."
)

collection = {
    "info": {
        "_postman_id": "c54eaa4a-c613-472d-8c4b-588f58c42755",
        "name": "Job Search API",
        "description": DESCRIPTION,
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "item": [auth_folder, categories_folder, vacancies_folder, resumes_folder, applications_folder, profile_folder, e2e_folder],
    "variable": [
        {"key": "baseUrl", "value": "http://jobsearch.localtest.me:8081"},
        {"key": "employerToken", "value": ""},
        {"key": "applicantToken", "value": ""},
        {"key": "categoryId", "value": "1"},
        {"key": "vacancyId", "value": "1"},
        {"key": "resumeId", "value": "1"},
        {"key": "applicationId", "value": "1"},
        {"key": "e2eEmployerEmail", "value": ""},
        {"key": "e2eApplicantEmail", "value": ""},
    ],
}


NUMERIC_VARIABLES = ("categoryId", "vacancyId", "resumeId", "applicationId")


def unquote_numeric(node):
    if isinstance(node, dict):
        body = node.get("body")
        if isinstance(body, dict) and body.get("mode") == "raw":
            for name in NUMERIC_VARIABLES:
                body["raw"] = body["raw"].replace('"{{%s}}"' % name, "{{%s}}" % name)
        for value in node.values():
            unquote_numeric(value)
    elif isinstance(node, list):
        for value in node:
            unquote_numeric(value)


unquote_numeric(collection)


E2E_EXAMPLES = {
    "1. Регистрация работодателя": "register_201",
    "2. Регистрация соискателя": "register_201",
    "3. Вход работодателя": "login_200",
    "4. Вход соискателя": "setup_login_applicant",
    "5. Категории": "categories_200",
    "6. Работодатель создаёт вакансию": "vacancies_create_201",
    "7. Соискатель создаёт резюме": "resumes_create_201",
    "8. Отклик на вакансию": "applications_create_201",
    "9. Вакансия видна в списке": "vacancies_list_200",
    "10. Профиль соискателя": "profile_200",
    "11. Мои отклики (заглушка)": "applications_list_200",
    "12. Смена статуса (заглушка)": "applications_status_200",
}


def attach_e2e_examples(node):
    if isinstance(node, dict):
        if node.get("name") in E2E_EXAMPLES and "request" in node:
            node["response"] = [example(E2E_EXAMPLES[node["name"]], "ответ шага сценария")]
        for value in node.values():
            attach_e2e_examples(value)
    elif isinstance(node, list):
        for value in node:
            attach_e2e_examples(value)


attach_e2e_examples(collection)


def environment(name, base):
    return {
        "id": str(uuid.uuid4()),
        "name": name,
        "values": [{"key": "baseUrl", "value": base, "type": "default", "enabled": True}],
        "_postman_variable_scope": "environment",
    }


def write(name, payload):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


write("job-search-api.postman_collection.json", collection)
write("job-search-k3d.postman_environment.json", environment("Job Search: k3d", "http://jobsearch.localtest.me:8081"))
write("job-search-local.postman_environment.json", environment("Job Search: local", "http://localhost:8080"))
print("written to", OUT)
