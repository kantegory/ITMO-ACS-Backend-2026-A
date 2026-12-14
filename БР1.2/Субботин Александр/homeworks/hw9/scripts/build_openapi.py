"""ДЗ9: сборка OpenAPI 3.0 публичного API (api-gateway) и спецификаций по сервисам.
Схемы — по DTO (user/chat) и proto (property/booking), примеры — реальные ответы стенда
из samples.json (scripts/capture.py).

    python3 scripts/build_openapi.py samples.json docs/openapi
"""
import copy
import json
import pathlib
import sys

import yaml

SAMPLES = {s["name"]: s for s in json.load(open(sys.argv[1] if len(sys.argv) > 1 else "samples.json"))}
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else "docs/openapi")
OUT.mkdir(parents=True, exist_ok=True)

ref = lambda name: {"$ref": f"#/components/schemas/{name}"}  # noqa: E731
UUID = {"type": "string", "format": "uuid"}
TS = {"type": "string", "format": "date-time"}

schemas = {
    "Error": {"type": "object", "description": "Единый формат ошибки всех сервисов",
              "required": ["code", "message"],
              "properties": {"code": {"type": "integer", "description": "HTTP-код"},
                             "message": {"type": "string"},
                             "details": {"description": "подробности (например, ошибки валидации)"}}},
    "Health": {"type": "object", "properties": {"service": {"type": "string"}, "status": {"type": "string", "enum": ["ok"]},
                                                "version": {"type": "string", "description": "версия сборки (sha-<коммит> в CI)"}}},
    "RegisterRequest": {"type": "object", "required": ["email", "password", "full_name"],
                        "properties": {"email": {"type": "string", "format": "email"},
                                       "password": {"type": "string", "minLength": 6, "format": "password"},
                                       "full_name": {"type": "string"},
                                       "phone": {"type": "string", "nullable": True}}},
    "LoginRequest": {"type": "object", "required": ["email", "password"],
                     "properties": {"email": {"type": "string", "format": "email"},
                                    "password": {"type": "string", "format": "password"}}},
    "TokenResponse": {"type": "object", "required": ["access_token"],
                      "properties": {"access_token": {"type": "string", "description": "JWT (HS256), срок жизни 24 ч"}}},
    "User": {"type": "object", "properties": {"id": UUID, "email": {"type": "string", "format": "email"},
                                              "phone": {"type": "string", "nullable": True}, "full_name": {"type": "string"},
                                              "is_active": {"type": "boolean"}, "created_at": TS, "updated_at": TS}},
    "Pagination": {"type": "object", "properties": {"limit": {"type": "integer"}, "offset": {"type": "integer"},
                                                    "total": {"type": "integer"}}},
    "Property": {"type": "object", "properties": {
        "id": UUID, "owner_id": UUID, "title": {"type": "string"}, "description": {"type": "string"},
        "property_type": {"type": "string", "example": "apartment", "description": "apartment | house | room"},
        "price_per_night": {"type": "number", "format": "double"}, "currency": {"type": "string", "example": "RUB"},
        "city": {"type": "string"}, "address": {"type": "string"}, "lat": {"type": "number"}, "lon": {"type": "number"},
        "rooms": {"type": "integer"}, "beds": {"type": "integer"}, "max_guests": {"type": "integer"},
        "area_m2": {"type": "number"}, "check_in_time": {"type": "string", "pattern": "^\\d{2}:\\d{2}$", "example": "14:00"},
        "check_out_time": {"type": "string", "pattern": "^\\d{2}:\\d{2}$", "example": "12:00"}, "rules": {"type": "string"},
        "status": {"type": "string", "example": "active"}, "created_at": TS, "updated_at": TS}},
    "CreatePropertyRequest": {"type": "object", "required": ["title", "description", "property_type", "price_per_night", "city", "max_guests"],
                              "properties": {
        "title": {"type": "string"}, "description": {"type": "string"},
        "property_type": {"type": "string", "enum": ["apartment", "house", "room"]},
        "price_per_night": {"type": "number", "minimum": 0}, "city": {"type": "string"},
        "max_guests": {"type": "integer", "minimum": 1}, "address": {"type": "string"}, "rooms": {"type": "integer"},
        "beds": {"type": "integer"}, "area_m2": {"type": "number"},
        "check_in_time": {"type": "string", "pattern": "^\\d{2}:\\d{2}(:\\d{2})?$", "example": "14:00"},
        "check_out_time": {"type": "string", "pattern": "^\\d{2}:\\d{2}(:\\d{2})?$", "example": "12:00"},
        "rules": {"type": "string"}, "amenity_ids": {"type": "array", "items": UUID}}},
    "UpdatePropertyRequest": {"type": "object", "description": "передаются только изменяемые поля", "properties": {
        "title": {"type": "string"}, "description": {"type": "string"}, "price_per_night": {"type": "number"},
        "city": {"type": "string"}, "max_guests": {"type": "integer"}, "address": {"type": "string"},
        "rules": {"type": "string"}, "status": {"type": "string", "enum": ["active", "inactive"]}}},
    "PropertyList": {"type": "object", "properties": {"items": {"type": "array", "items": ref("Property")},
                                                      "pagination": ref("Pagination")}},
    "FavoriteList": {"type": "object", "properties": {"items": {"type": "array", "items": ref("Property")}}},
    "Booking": {"type": "object", "properties": {
        "id": UUID, "property_id": UUID, "tenant_id": UUID, "start_date": {"type": "string", "format": "date"},
        "end_date": {"type": "string", "format": "date"}, "guests_count": {"type": "integer"},
        "price_total": {"type": "number"}, "status": {"type": "string", "enum": ["pending", "approved", "rejected", "cancelled", "completed"]},
        "created_at": TS, "updated_at": TS}},
    "CreateBookingRequest": {"type": "object", "required": ["property_id", "start_date", "end_date", "guests_count"],
                             "properties": {"property_id": UUID, "start_date": {"type": "string", "format": "date"},
                                            "end_date": {"type": "string", "format": "date"},
                                            "guests_count": {"type": "integer", "minimum": 1}}},
    "UpdateBookingStatusRequest": {"type": "object", "required": ["status"],
                                   "properties": {"status": {"type": "string", "enum": ["approved", "rejected", "cancelled", "completed"],
                                                                      "description": "approved/rejected/completed — владелец, cancelled — арендатор или владелец"}}},
    "BookingList": {"type": "object", "properties": {"items": {"type": "array", "items": ref("Booking")},
                                                     "pagination": ref("Pagination")}},
    "CreateReviewRequest": {"type": "object", "required": ["booking_id", "rating"],
                            "properties": {"booking_id": UUID, "rating": {"type": "integer", "minimum": 1, "maximum": 5},
                                           "text": {"type": "string"}}},
    "Review": {"type": "object", "properties": {"id": UUID, "booking_id": UUID, "property_id": UUID, "author_id": UUID,
                                                "rating": {"type": "integer"}, "text": {"type": "string"}, "created_at": TS}},
    "CreateChatRequest": {"type": "object", "required": ["participant_id"],
                          "properties": {"participant_id": {**UUID, "description": "второй участник (обычно владелец объекта)"},
                                         "property_id": {**UUID, "nullable": True}, "booking_id": {**UUID, "nullable": True}}},
    "Chat": {"type": "object", "properties": {"id": UUID, "property_id": {**UUID, "nullable": True},
                                              "booking_id": {**UUID, "nullable": True}, "created_at": TS,
                                              "participants": {"type": "array", "items": UUID}}},
    "ChatList": {"type": "object", "properties": {"items": {"type": "array", "items": ref("Chat")}, "pagination": ref("Pagination")}},
    "SendMessageRequest": {"type": "object", "required": ["text"], "properties": {"text": {"type": "string", "minLength": 1}}},
    "Message": {"type": "object", "properties": {"id": UUID, "chat_id": UUID, "sender_id": UUID, "text": {"type": "string"},
                                                 "is_read": {"type": "boolean"}, "created_at": TS}},
    "MessageList": {"type": "object", "properties": {"items": {"type": "array", "items": ref("Message")}, "pagination": ref("Pagination")}},
}


def example(name):
    s = SAMPLES.get(name)
    return None if s is None else s["response"]


def req_example(name):
    s = SAMPLES.get(name)
    return None if s is None else s["body"]


def err(code, desc, sample):
    content = {"application/json": {"schema": ref("Error")}}
    ex = example(sample) if sample else None
    if ex is not None:
        content["application/json"]["example"] = ex
    return {"description": desc, "content": content}


def op(tag, summary, ok_code, ok_schema, ok_sample, *, body=None, body_sample=None, auth=True, params=None,
       errors=(), description=None):
    o = {"tags": [tag], "summary": summary, "operationId": None, "responses": {}}
    if description:
        o["description"] = description
    if not auth:
        o["security"] = []
    if params:
        o["parameters"] = params
    if body:
        content = {"schema": ref(body)}
        if body_sample and req_example(body_sample) is not None:
            content["example"] = req_example(body_sample)
        o["requestBody"] = {"required": True, "content": {"application/json": content}}
    ok = {"description": "Успешно"}
    if ok_schema:
        ok["content"] = {"application/json": {"schema": ref(ok_schema)}}
        if ok_sample and example(ok_sample) is not None:
            ok["content"]["application/json"]["example"] = example(ok_sample)
    o["responses"][str(ok_code)] = ok
    for code, desc, sample in errors:
        o["responses"][str(code)] = err(code, desc, sample)
    if auth:
        o["responses"].setdefault("401", err(401, "Нет или недействителен JWT", "Профиль: без токена"))
    return o


def p_path(name, desc):
    return {"name": name, "in": "path", "required": True, "description": desc, "schema": UUID}


def q(name, typ, desc, **kw):
    return {"name": name, "in": "query", "required": False, "description": desc, "schema": {"type": typ, **kw}}


paging = [q("limit", "integer", "размер страницы", default=20, maximum=100), q("offset", "integer", "смещение", default=0)]

paths = {
    "/health": {"get": op("Health", "Проверка доступности api-gateway", 200, "Health", "Проверка доступности", auth=False)},
    "/api/v1/auth/register": {"post": op("Auth", "Регистрация", 201, "User", "Регистрация", body="RegisterRequest",
                                         body_sample="Регистрация", auth=False,
                                         errors=[(400, "Невалидные данные", "Регистрация: невалидные данные"),
                                                 (409, "Email или телефон заняты", "Регистрация: email занят")])},
    "/api/v1/auth/login": {"post": op("Auth", "Вход: получение JWT", 200, "TokenResponse", "Вход", body="LoginRequest",
                                      body_sample="Вход", auth=False,
                                      errors=[(401, "Неверный email или пароль", "Вход: неверный пароль")])},
    "/api/v1/users/me": {"get": op("Users", "Профиль текущего пользователя", 200, "User", "Профиль")},
    "/api/v1/properties": {
        "get": op("Properties", "Поиск объявлений с фильтрами", 200, "PropertyList", "Поиск объявлений", auth=False,
                  params=[q("city", "string", "город"), q("propertyType", "string", "тип: apartment, house, room"),
                          q("priceMin", "number", "минимальная цена за ночь"), q("priceMax", "number", "максимальная цена за ночь"),
                          q("rooms", "integer", "число комнат"), q("maxGuests", "integer", "не меньше гостей"), *paging],
                  errors=[(400, "Некорректное значение фильтра", "Поиск объявлений: некорректный фильтр")]),
        "post": op("Properties", "Создать объявление", 200, "Property", "Создать объявление", body="CreatePropertyRequest",
                   body_sample="Создать объявление",
                   errors=[(400, "Невалидные данные", "Создать объявление: невалидные данные")]),
    },
    "/api/v1/properties/{propertyId}": {
        "parameters": [p_path("propertyId", "ID объявления")],
        "get": op("Properties", "Карточка объявления", 200, "Property", "Карточка объявления", auth=False,
                  errors=[(404, "Объявление не найдено", "Карточка объявления: не найдено")]),
        "patch": op("Properties", "Изменить объявление (только владелец)", 200, "Property", "Изменить объявление",
                    body="UpdatePropertyRequest", body_sample="Изменить объявление",
                    errors=[(403, "Объявление принадлежит другому пользователю", "Изменить объявление: чужое"),
                            (404, "Объявление не найдено", "Карточка объявления: не найдено")]),
        "delete": op("Properties", "Удалить объявление (только владелец)", 200, None, None,
                     errors=[(403, "Объявление принадлежит другому пользователю", "Изменить объявление: чужое")]),
    },
    "/api/v1/users/me/properties": {"get": op("Properties", "Мои объявления", 200, "PropertyList", "Мои объявления", params=paging)},
    "/api/v1/favorites": {"get": op("Favorites", "Избранное", 200, "FavoriteList", "Избранное")},
    "/api/v1/favorites/{propertyId}": {
        "parameters": [p_path("propertyId", "ID объявления")],
        "post": op("Favorites", "Добавить в избранное", 200, None, None),
        "delete": op("Favorites", "Удалить из избранного", 200, None, None),
    },
    "/api/v1/bookings": {
        "get": op("Bookings", "Мои бронирования (арендатор)", 200, "BookingList", "Мои бронирования",
                  params=[q("status", "string", "фильтр по статусу"), *paging]),
        "post": op("Bookings", "Забронировать объект", 200, "Booking", "Забронировать", body="CreateBookingRequest",
                   body_sample="Забронировать",
                   description="Стоимость = цена за ночь × число ночей. Даты не должны пересекаться с существующими бронированиями.",
                   errors=[(409, "Даты пересекаются с другим бронированием", "Забронировать: даты заняты"),
                           (422, "Некорректные даты (end_date ≤ start_date) или гостей больше max_guests",
                            "Забронировать: некорректные даты")]),
    },
    "/api/v1/bookings/{bookingId}": {
        "parameters": [p_path("bookingId", "ID бронирования")],
        "get": op("Bookings", "Бронирование", 200, "Booking", "Бронирование"),
        "patch": op("Bookings", "Сменить статус бронирования", 200, "Booking", "Подтвердить бронирование",
                    body="UpdateBookingStatusRequest", body_sample="Подтвердить бронирование",
                    errors=[(400, "Неизвестный статус", "Сменить статус: неизвестный"),
                            (403, "Статус меняет владелец объекта (отмену — также арендатор)", "Сменить статус: не владелец")]),
    },
    "/api/v1/users/me/owner/bookings": {"get": op("Bookings", "Бронирования моих объектов (владелец)", 200, "BookingList",
                                                  "Бронирования моих объектов", params=[q("status", "string", "фильтр по статусу"), *paging])},
    "/api/v1/reviews": {"post": op("Reviews", "Оставить отзыв", 200, "Review", "Оставить отзыв", body="CreateReviewRequest",
                                   body_sample="Оставить отзыв",
                                   errors=[(422, "Бронирование ещё не завершено", "Отзыв: бронирование не завершено")])},
    "/api/v1/chats": {
        "get": op("Chats", "Мои чаты", 200, "ChatList", "Мои чаты", params=paging),
        "post": op("Chats", "Создать чат", 201, "Chat", "Создать чат", body="CreateChatRequest", body_sample="Создать чат"),
    },
    "/api/v1/chats/{chatId}/messages": {
        "parameters": [p_path("chatId", "ID чата")],
        "get": op("Chats", "Сообщения чата", 200, "MessageList", "Сообщения чата", params=paging),
        "post": op("Chats", "Отправить сообщение", 201, "Message", "Отправить сообщение", body="SendMessageRequest",
                   body_sample="Отправить сообщение"),
    },
}

# operationId из метода и пути
for path, item in paths.items():
    for method, o in item.items():
        if method == "parameters":
            continue
        parts = [p.strip("{}") for p in path.replace("/api/v1/", "").strip("/").split("/") if p]
        o["operationId"] = method + "".join(x[:1].upper() + x[1:] for x in "_".join(parts).replace("-", "_").split("_"))

tags_meta = {
    "Health": "Проверка доступности",
    "Auth": "Регистрация и вход (user-service)",
    "Users": "Профиль (user-service)",
    "Properties": "Объявления (property-service, gRPC через api-gateway)",
    "Favorites": "Избранное (property-service)",
    "Bookings": "Бронирования (booking-service, gRPC через api-gateway)",
    "Reviews": "Отзывы (booking-service)",
    "Chats": "Чаты и сообщения (chat-service)",
}


def document(title, description, tags):
    doc_paths = {}
    for path, item in paths.items():
        sel = {m: o for m, o in item.items() if m == "parameters" or o["tags"][0] in tags}
        if any(m != "parameters" for m in sel):
            doc_paths[path] = copy.deepcopy(sel)
    used = set()

    def walk(x):
        if isinstance(x, dict):
            if "$ref" in x:
                used.add(x["$ref"].split("/")[-1])
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(doc_paths)
    changed = True
    while changed:  # транзитивные ссылки между схемами
        before = len(used)
        walk({k: schemas[k] for k in list(used)})
        changed = len(used) != before
    return {
        "openapi": "3.0.3",
        "info": {"title": title, "version": "1.0.0", "description": description,
                 "license": {"name": "MIT", "url": "https://opensource.org/licenses/MIT"},
                 "contact": {"name": "Субботин Александр", "url": "https://github.com/ZZISST/ITMO-ACS-Backend-2026-A"}},
        "servers": [{"url": "http://localhost:8080", "description": "Docker Compose (ЛР4/ЛР6)"},
                    {"url": "https://rental.localtest.me", "description": "Kubernetes, kind (ЛР7)"}],
        "security": [{"BearerAuth": []}],
        "tags": [{"name": t, "description": tags_meta[t]} for t in tags],
        "paths": doc_paths,
        "components": {
            "securitySchemes": {"BearerAuth": {"type": "http", "scheme": "bearer", "bearerFormat": "JWT",
                                               "description": "Токен из POST /api/v1/auth/login"}},
            "schemas": {k: schemas[k] for k in sorted(used)},
        },
    }


specs = {
    "rental-api.yaml": ("Сервис аренды недвижимости — публичное API",
                        "Всё публичное API через api-gateway. Ошибки — в едином формате `Error`.", list(tags_meta)),
    "user-service.yaml": ("user-service", "Регистрация, вход (JWT), профиль.", ["Health", "Auth", "Users"]),
    "property-service.yaml": ("property-service", "Объявления и избранное. Внутри — gRPC, наружу — REST через api-gateway.",
                              ["Properties", "Favorites"]),
    "booking-service.yaml": ("booking-service", "Бронирования и отзывы; публикует события в RabbitMQ.", ["Bookings", "Reviews"]),
    "chat-service.yaml": ("chat-service", "Чаты арендатора с владельцем.", ["Chats"]),
}
for fname, (title, desc, tags) in specs.items():
    (OUT / fname).write_text(yaml.safe_dump(document(title, desc, tags), allow_unicode=True, sort_keys=False, width=120))
    print("written", OUT / fname)
