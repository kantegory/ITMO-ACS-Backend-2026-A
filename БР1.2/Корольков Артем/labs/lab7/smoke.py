import json
import sys
import uuid
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


base = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8080"


def call(path, *, expect, data=None, token=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if data is not None:
        headers["Content-Type"] = "application/json"
    payload = json.dumps(data).encode() if data is not None else None
    request = Request(base + path, data=payload, headers=headers)
    try:
        with urlopen(request, timeout=30) as response:
            code, content = response.status, response.read()
    except HTTPError as error:
        code, content = error.code, error.read()
    except URLError as error:
        raise SystemExit(f"{path}: {error.reason}") from error
    if code != expect:
        raise SystemExit(f"{request.get_method()} {path}: HTTP {code}, ожидался {expect}")
    print(f"{request.get_method()} {path}: HTTP {code}")
    try:
        return json.loads(content)
    except ValueError:
        return None


call("/health", expect=200)
call("/users/me", expect=401)
call("/internal", expect=404)
restaurants = call("/restaurants", expect=200)["items"]
if not restaurants:
    raise SystemExit("Нет ресторанов. На чистом стенде выполни npm run seed:restaurant.")
demo = {
    "name": "Demo Lab 7",
    "email": f"lab7-{uuid.uuid4().hex[:12]}@example.com",
    "password": uuid.uuid4().hex,
}
call("/auth/register", expect=201, data=demo)
token = call("/auth/login", expect=200, data={"email": demo["email"], "password": demo["password"]})["token"]
when = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
reservation = call(
    f"/restaurants/{restaurants[0]['id']}/reservations",
    expect=201,
    token=token,
    data={"guests_count": 2, "reservation_datetime": when},
)
history = call("/users/me/reservations", expect=200, token=token)["items"]
if not any(item["id"] == reservation["id"] for item in history):
    raise SystemExit("Бронь отсутствует в истории")
print("Бронь найдена в истории. ID:", reservation["id"])