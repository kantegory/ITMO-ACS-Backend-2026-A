"""ДЗ9: сборка Postman-коллекции (v2.1) и окружений из samples.json.

    python3 scripts/build_postman.py samples.json postman
"""
import json
import pathlib
import sys

SAMPLES = {s["name"]: s for s in json.load(open(sys.argv[1] if len(sys.argv) > 1 else "samples.json"))}
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "postman")
OUT.mkdir(parents=True, exist_ok=True)

REASONS = {200: "OK", 201: "Created", 204: "No Content", 400: "Bad Request", 401: "Unauthorized",
           403: "Forbidden", 404: "Not Found", 409: "Conflict", 422: "Unprocessable Entity", 500: "Internal Server Error"}


def url(path, query=None):
    parts = [p for p in path.strip("/").split("/") if p]
    u = {"raw": "{{baseUrl}}/" + "/".join(parts), "host": ["{{baseUrl}}"], "path": parts}
    if query:
        u["query"] = [{"key": k, "value": str(v)} for k, v in query.items()]
        u["raw"] += "?" + "&".join(f"{k}={v}" for k, v in query.items())
    return u


def body(b):
    if b is None:
        return None
    return {"mode": "raw", "raw": json.dumps(b, ensure_ascii=False, indent=2), "options": {"raw": {"language": "json"}}}


def example(sample_name, req):
    s = SAMPLES.get(sample_name)
    if not s:
        return None
    return {"name": f"{s['status']} {REASONS.get(s['status'], '')} — {sample_name}",
            "originalRequest": {**req, "url": url(s["path"], s["query"] or None), **({"body": body(s["body"])} if s["body"] is not None else {})},
            "status": REASONS.get(s["status"], ""), "code": s["status"], "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json"}],
            "body": json.dumps(s["response"], ensure_ascii=False, indent=2) if s["response"] is not None else ""}


def script(lines):
    return {"type": "text/javascript", "exec": lines}


def request(name, method, path, *, desc, b=None, query=None, public=False, tests=None, pre=None, examples=()):
    req = {"method": method, "header": [{"key": "Content-Type", "value": "application/json"}], "url": url(path, query),
           "description": desc}
    if b is not None:
        req["body"] = body(b)
    if public:
        req["auth"] = {"type": "noauth"}
    item = {"name": name, "request": req, "response": [e for e in (example(x, req) for x in examples) if e]}
    events = []
    if pre:
        events.append({"listen": "prerequest", "script": script(pre)})
    if tests:
        events.append({"listen": "test", "script": script(tests)})
    if events:
        item["event"] = events
    return item


def status_test(code):
    return [f'pm.test("статус {code}", () => pm.response.to.have.status({code}));']


auth = {"name": "Auth", "description": "Регистрация и вход (user-service). «Вход» сохраняет `accessToken` для остальных запросов.",
        "item": [
    request("Регистрация", "POST", "/api/v1/auth/register", public=True,
            desc="Создаёт пользователя. Email генерируется Pre-request скриптом, чтобы запрос можно было повторять.",
            b={"email": "{{email}}", "password": "{{password}}", "full_name": "Иван Владельцев"},
            pre=['pm.collectionVariables.set("email", `user${Date.now()}@rental.local`);',
                 'if (!pm.collectionVariables.get("password")) pm.collectionVariables.set("password", "secret123");'],
            tests=status_test(201) + ['pm.collectionVariables.set("userId", pm.response.json().id);'],
            examples=["Регистрация", "Регистрация: email занят", "Регистрация: невалидные данные"]),
    request("Вход", "POST", "/api/v1/auth/login", public=True, desc="Возвращает JWT; Post-response скрипт сохраняет его в `accessToken`.",
            b={"email": "{{email}}", "password": "{{password}}"},
            tests=status_test(200) + ['const token = pm.response.json().access_token;',
                                      'pm.test("есть access_token", () => pm.expect(token).to.be.a("string"));',
                                      'pm.collectionVariables.set("accessToken", token);'],
            examples=["Вход", "Вход: неверный пароль"]),
    request("Профиль", "GET", "/api/v1/users/me", desc="Текущий пользователь по JWT.",
            tests=status_test(200), examples=["Профиль", "Профиль: без токена"]),
]}

properties = {"name": "Properties", "description": "Объявления (property-service, gRPC за api-gateway).", "item": [
    request("Создать объявление", "POST", "/api/v1/properties", desc="Владельцем становится текущий пользователь.",
            b=SAMPLES["Создать объявление"]["body"],
            tests=status_test(200) + ['const p = pm.response.json();', 'pm.collectionVariables.set("propertyId", p.id);',
                                      'pm.collectionVariables.set("ownerId", p.owner_id);'],
            examples=["Создать объявление", "Создать объявление: невалидные данные", "Создать объявление: без токена"]),
    request("Поиск объявлений", "GET", "/api/v1/properties", public=True,
            desc="Фильтры: city, propertyType, priceMin, priceMax, rooms, maxGuests; пагинация limit/offset.",
            query={"city": "Санкт-Петербург", "propertyType": "apartment", "priceMax": 6000, "limit": 10},
            tests=status_test(200) + ['pm.test("items — массив", () => pm.expect(pm.response.json().items).to.be.an("array"));'],
            examples=["Поиск объявлений"]),
    request("Карточка объявления", "GET", "/api/v1/properties/{{propertyId}}", public=True, desc="Полная информация об объекте.",
            tests=status_test(200), examples=["Карточка объявления", "Карточка объявления: не найдено"]),
    request("Изменить объявление", "PATCH", "/api/v1/properties/{{propertyId}}", desc="Только владелец; передаются изменяемые поля.",
            b={"price_per_night": 4900}, tests=status_test(200),
            examples=["Изменить объявление", "Изменить объявление: чужое"]),
    request("Мои объявления", "GET", "/api/v1/users/me/properties", desc="Объявления текущего пользователя.",
            query={"limit": 10}, tests=status_test(200), examples=["Мои объявления"]),
]}

favorites = {"name": "Favorites", "description": "Избранное (property-service).", "item": [
    request("Добавить в избранное", "POST", "/api/v1/favorites/{{propertyId}}", desc="Добавляет объект в избранное.",
            b={}, tests=status_test(200), examples=["Добавить в избранное"]),
    request("Избранное", "GET", "/api/v1/favorites", desc="Список избранных объектов.", tests=status_test(200), examples=["Избранное"]),
    request("Удалить из избранного", "DELETE", "/api/v1/favorites/{{propertyId}}", desc="Убирает объект из избранного.",
            tests=status_test(200), examples=["Удалить из избранного"]),
]}

booking_pre = ['const start = new Date(Date.now() + (60 + Math.floor(Math.random() * 900)) * 86400000);',
               'const end = new Date(start.getTime() + 3 * 86400000);',
               'pm.collectionVariables.set("startDate", start.toISOString().slice(0, 10));',
               'pm.collectionVariables.set("endDate", end.toISOString().slice(0, 10));']
bookings = {"name": "Bookings", "description": "Бронирования и отзывы (booking-service). Смена статуса — от имени владельца объекта.", "item": [
    request("Забронировать", "POST", "/api/v1/bookings", desc="Даты генерируются Pre-request скриптом; стоимость считает сервис.",
            b={"property_id": "{{propertyId}}", "start_date": "{{startDate}}", "end_date": "{{endDate}}", "guests_count": 2},
            pre=booking_pre, tests=status_test(200) + ['pm.collectionVariables.set("bookingId", pm.response.json().id);',
                                                       'pm.test("статус pending", () => pm.expect(pm.response.json().status).to.eql("pending"));'],
            examples=["Забронировать", "Забронировать: даты заняты", "Забронировать: некорректные даты"]),
    request("Мои бронирования", "GET", "/api/v1/bookings", desc="Бронирования арендатора.", query={"limit": 10},
            tests=status_test(200), examples=["Мои бронирования"]),
    request("Бронирование", "GET", "/api/v1/bookings/{{bookingId}}", desc="Одно бронирование.", tests=status_test(200),
            examples=["Бронирование"]),
    request("Бронирования моих объектов", "GET", "/api/v1/users/me/owner/bookings", desc="Для владельца объектов.",
            query={"limit": 10}, tests=status_test(200), examples=["Бронирования моих объектов"]),
    request("Сменить статус", "PATCH", "/api/v1/bookings/{{bookingId}}",
            desc="approved / rejected / completed — владелец объекта; cancelled — арендатор или владелец.",
            b={"status": "approved"}, examples=["Подтвердить бронирование", "Сменить статус: не владелец", "Сменить статус: неизвестный"]),
    request("Оставить отзыв", "POST", "/api/v1/reviews", desc="Только после завершения бронирования (status=completed).",
            b={"booking_id": "{{bookingId}}", "rating": 5, "text": "Отличная квартира!"},
            examples=["Оставить отзыв", "Отзыв: бронирование не завершено"]),
]}

chats = {"name": "Chats", "description": "Чаты арендатора с владельцем (chat-service).", "item": [
    request("Создать чат", "POST", "/api/v1/chats", desc="Чат с владельцем объекта.",
            b={"participant_id": "{{ownerId}}", "property_id": "{{propertyId}}"},
            tests=status_test(201) + ['pm.collectionVariables.set("chatId", pm.response.json().id);'], examples=["Создать чат"]),
    request("Мои чаты", "GET", "/api/v1/chats", desc="Чаты текущего пользователя.", tests=status_test(200), examples=["Мои чаты"]),
    request("Отправить сообщение", "POST", "/api/v1/chats/{{chatId}}/messages", desc="Сообщение в чат.",
            b={"text": "Здравствуйте! Можно заехать в 13:00?"}, tests=status_test(201), examples=["Отправить сообщение"]),
    request("Сообщения чата", "GET", "/api/v1/chats/{{chatId}}/messages", desc="История сообщений.",
            tests=status_test(200), examples=["Сообщения чата"]),
]}

e2e = {"name": "E2E: бронирование", "description":
       "Сквозной сценарий основного процесса: регистрация → вход → поиск → карточка случайного объекта → "
       "бронирование → чат с владельцем. Предварительно в системе должны быть объявления (папка Properties или сид).",
       "item": [
    request("1. Регистрация арендатора", "POST", "/api/v1/auth/register", public=True, desc="Новый пользователь.",
            b={"email": "{{email}}", "password": "{{password}}", "full_name": "Пётр Арендаторов"},
            pre=['pm.collectionVariables.set("email", `tenant${Date.now()}@rental.local`);',
                 'pm.collectionVariables.set("password", "secret123");'], tests=status_test(201)),
    request("2. Вход", "POST", "/api/v1/auth/login", public=True, desc="Сохраняет токен.",
            b={"email": "{{email}}", "password": "{{password}}"},
            tests=status_test(200) + ['pm.collectionVariables.set("accessToken", pm.response.json().access_token);']),
    request("3. Поиск объявлений", "GET", "/api/v1/properties", public=True, desc="Выбирает случайный объект из выдачи.",
            query={"city": "Санкт-Петербург", "limit": 20},
            tests=status_test(200) + ['const items = pm.response.json().items || [];',
                                      'pm.test("есть объявления", () => pm.expect(items.length).to.be.above(0));',
                                      'const p = items[Math.floor(Math.random() * items.length)];',
                                      'pm.collectionVariables.set("propertyId", p.id);',
                                      'pm.collectionVariables.set("ownerId", p.owner_id);']),
    request("4. Карточка объекта", "GET", "/api/v1/properties/{{propertyId}}", public=True, desc="Детали выбранного объекта.",
            tests=status_test(200) + ['pm.test("тот же объект", () => pm.expect(pm.response.json().id).to.eql(pm.collectionVariables.get("propertyId")));']),
    request("5. Бронирование", "POST", "/api/v1/bookings", desc="Бронирует объект на 3 ночи.",
            b={"property_id": "{{propertyId}}", "start_date": "{{startDate}}", "end_date": "{{endDate}}", "guests_count": 1},
            pre=booking_pre, tests=status_test(200) + ['pm.collectionVariables.set("bookingId", pm.response.json().id);',
                                                       'pm.test("цена > 0", () => pm.expect(pm.response.json().price_total).to.be.above(0));']),
    request("6. Чат с владельцем", "POST", "/api/v1/chats", desc="Начинает переписку по объекту.",
            b={"participant_id": "{{ownerId}}", "property_id": "{{propertyId}}"},
            tests=status_test(201) + ['pm.collectionVariables.set("chatId", pm.response.json().id);']),
    request("7. Сообщение владельцу", "POST", "/api/v1/chats/{{chatId}}/messages", desc="Первое сообщение.",
            b={"text": "Здравствуйте! Забронировал(а) ваш объект, подскажите про заселение."}, tests=status_test(201)),
]}

variables = ["accessToken", "email", "password", "userId", "propertyId", "ownerId", "bookingId", "chatId", "startDate", "endDate"]
collection = {
    "info": {"name": "Сервис аренды недвижимости",
             "description": "Публичное API через api-gateway (`/api/v1`). Авторизация — Bearer `{{accessToken}}` на уровне коллекции; "
                            "токен сохраняет запрос «Вход». Окружения: `local` (Docker Compose) и `cloud` (Kubernetes).",
             "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
    "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{accessToken}}", "type": "string"}]},
    "item": [auth, properties, favorites, bookings, e2e, chats],
    "variable": [{"key": v, "value": ""} for v in variables],
}
(OUT / "rental.postman_collection.json").write_text(json.dumps(collection, ensure_ascii=False, indent=2))
for name, base in [("local", "http://localhost:8080"), ("cloud", "https://rental.localtest.me")]:
    env = {"name": f"rental — {name}", "values": [{"key": "baseUrl", "value": base, "type": "default", "enabled": True}],
           "_postman_variable_scope": "environment"}
    (OUT / f"{name}.postman_environment.json").write_text(json.dumps(env, ensure_ascii=False, indent=2))
n_req = sum(len(f["item"]) for f in collection["item"])
n_ex = sum(len(i["response"]) for f in collection["item"] for i in f["item"])
print(f"collection: {len(collection['item'])} папок, {n_req} запросов, {n_ex} examples")
