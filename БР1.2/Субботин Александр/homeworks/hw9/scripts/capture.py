"""ДЗ9: прогон всех эндпоинтов публичного API на живом стенде и сохранение реальных
запросов/ответов в samples.json — из них собираются примеры OpenAPI и Examples Postman.

    python3 scripts/capture.py https://rental.localtest.me samples.json
"""
import json
import ssl
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "https://rental.localtest.me"
OUT = sys.argv[2] if len(sys.argv) > 2 else "samples.json"
CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE  # локальный стенд с сертификатом собственного CA

samples = []


def call(name, method, path, body=None, token=None, query=None, expect=None):
    url = f"{BASE}{path}"
    if query:
        url += "?" + "&".join(f"{k}={urllib.parse.quote(str(v))}" for k, v in query.items())
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, context=CTX, timeout=15) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    try:
        resp = json.loads(raw) if raw else None
    except ValueError:
        resp = raw.decode(errors="replace")
    samples.append({"name": name, "method": method, "path": path, "query": query or {},
                    "auth": bool(token), "body": body, "status": status, "response": resp})
    mark = "ok " if (expect is None or status == expect) else "!! "
    print(f"{mark}{status} {method:6} {path}  {name}")
    return status, resp


import urllib.parse  # noqa: E402

ts = int(time.time())
owner = {"email": f"owner{ts}@rental.local", "password": "secret123", "full_name": "Иван Владельцев"}
tenant = {"email": f"tenant{ts}@rental.local", "password": "secret123", "full_name": "Пётр Арендаторов"}

call("Проверка доступности", "GET", "/health", expect=200)

# --- Auth ---
_, owner_user = call("Регистрация", "POST", "/api/v1/auth/register", owner, expect=201)
call("Регистрация: email занят", "POST", "/api/v1/auth/register", owner, expect=409)
call("Регистрация: невалидные данные", "POST", "/api/v1/auth/register", {"email": "not-an-email", "password": "1"}, expect=400)
_, tok = call("Вход", "POST", "/api/v1/auth/login", {"email": owner["email"], "password": owner["password"]}, expect=200)
owner_token = tok["access_token"]
call("Вход: неверный пароль", "POST", "/api/v1/auth/login", {"email": owner["email"], "password": "wrong-pass"}, expect=401)
call("Профиль", "GET", "/api/v1/users/me", token=owner_token, expect=200)
call("Профиль: без токена", "GET", "/api/v1/users/me", expect=401)

_, tenant_user = call("Регистрация арендатора", "POST", "/api/v1/auth/register", tenant, expect=201)
_, tok = call("Вход арендатора", "POST", "/api/v1/auth/login", {"email": tenant["email"], "password": tenant["password"]}, expect=200)
tenant_token = tok["access_token"]

# --- Properties ---
prop_body = {"title": "Квартира у Невского проспекта", "description": "2 комнаты, 5 минут до метро, свежий ремонт",
             "property_type": "apartment", "price_per_night": 4500, "city": "Санкт-Петербург", "max_guests": 4,
             "address": "Невский пр., 28", "rooms": 2, "beds": 3, "area_m2": 54.5,
             "check_in_time": "14:00", "check_out_time": "12:00", "rules": "Без курения и вечеринок"}
_, prop = call("Создать объявление", "POST", "/api/v1/properties", prop_body, token=owner_token, expect=200)
pid = prop["id"]
call("Создать объявление: без токена", "POST", "/api/v1/properties", prop_body, expect=401)
call("Создать объявление: невалидные данные", "POST", "/api/v1/properties", {"title": ""}, token=owner_token, expect=400)
call("Поиск объявлений", "GET", "/api/v1/properties",
     query={"city": "Санкт-Петербург", "propertyType": "apartment", "priceMax": 6000, "maxGuests": 2, "limit": 10}, expect=200)
call("Карточка объявления", "GET", f"/api/v1/properties/{pid}", expect=200)
call("Поиск объявлений: некорректный фильтр", "GET", "/api/v1/properties", query={"priceMin": "дорого"}, expect=400)
call("Карточка объявления: не найдено", "GET", "/api/v1/properties/00000000-0000-0000-0000-000000000000", expect=404)
call("Изменить объявление", "PATCH", f"/api/v1/properties/{pid}", {"price_per_night": 4900, "title": "Квартира у Невского (обновлено)"},
     token=owner_token, expect=200)
call("Изменить объявление: чужое", "PATCH", f"/api/v1/properties/{pid}", {"price_per_night": 1}, token=tenant_token, expect=403)
call("Мои объявления", "GET", "/api/v1/users/me/properties", token=owner_token, query={"limit": 10}, expect=200)

# --- Favorites ---
call("Добавить в избранное", "POST", f"/api/v1/favorites/{pid}", {}, token=tenant_token, expect=200)
call("Избранное", "GET", "/api/v1/favorites", token=tenant_token, expect=200)
call("Удалить из избранного", "DELETE", f"/api/v1/favorites/{pid}", token=tenant_token, expect=200)

# --- Bookings ---
book_body = {"property_id": pid, "start_date": "2027-03-10", "end_date": "2027-03-13", "guests_count": 2}
_, booking = call("Забронировать", "POST", "/api/v1/bookings", book_body, token=tenant_token, expect=200)
bid = booking["id"]
call("Забронировать: даты заняты", "POST", "/api/v1/bookings", book_body, token=tenant_token, expect=409)
call("Забронировать: некорректные даты", "POST", "/api/v1/bookings",
     {**book_body, "start_date": "2027-03-13", "end_date": "2027-03-10"}, token=tenant_token, expect=422)
call("Мои бронирования", "GET", "/api/v1/bookings", token=tenant_token, query={"limit": 10}, expect=200)
call("Бронирование", "GET", f"/api/v1/bookings/{bid}", token=tenant_token, expect=200)
call("Бронирования моих объектов", "GET", "/api/v1/users/me/owner/bookings", token=owner_token, query={"limit": 10}, expect=200)
call("Отзыв: бронирование не завершено", "POST", "/api/v1/reviews", {"booking_id": bid, "rating": 5, "text": "Отлично!"},
     token=tenant_token, expect=422)
call("Подтвердить бронирование", "PATCH", f"/api/v1/bookings/{bid}", {"status": "approved"}, token=owner_token, expect=200)
call("Сменить статус: не владелец", "PATCH", f"/api/v1/bookings/{bid}", {"status": "approved"}, token=tenant_token, expect=403)
call("Сменить статус: неизвестный", "PATCH", f"/api/v1/bookings/{bid}", {"status": "confirmed"}, token=owner_token, expect=400)
call("Завершить бронирование", "PATCH", f"/api/v1/bookings/{bid}", {"status": "completed"}, token=owner_token, expect=200)
call("Оставить отзыв", "POST", "/api/v1/reviews", {"booking_id": bid, "rating": 5, "text": "Отличная квартира, всё как на фото!"},
     token=tenant_token, expect=200)

# --- Chats ---
_, chat = call("Создать чат", "POST", "/api/v1/chats",
               {"participant_id": owner_user["id"], "property_id": pid}, token=tenant_token, expect=201)
cid = chat["id"] if isinstance(chat, dict) and "id" in chat else None
call("Мои чаты", "GET", "/api/v1/chats", token=tenant_token, expect=200)
if cid:
    call("Отправить сообщение", "POST", f"/api/v1/chats/{cid}/messages", {"text": "Здравствуйте! Можно заехать в 13:00?"},
         token=tenant_token, expect=201)
    call("Сообщения чата", "GET", f"/api/v1/chats/{cid}/messages", token=owner_token, expect=200)

# --- удаление (на отдельном объекте) ---
_, tmp = call("Создать объявление (для удаления)", "POST", "/api/v1/properties", {**prop_body, "title": "Временное"},
              token=owner_token, expect=200)
call("Удалить объявление", "DELETE", f"/api/v1/properties/{tmp['id']}", token=owner_token, expect=200)

json.dump(samples, open(OUT, "w"), ensure_ascii=False, indent=2)
print(f"\n{len(samples)} запросов → {OUT}")
