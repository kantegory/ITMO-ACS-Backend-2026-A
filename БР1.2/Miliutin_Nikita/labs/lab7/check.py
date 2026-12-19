"""Check the booking scenario through a local Gateway port-forward."""
import argparse
import json
import secrets
import time
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def request(base, path, *, status=200, token=None, body=None, method=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    payload = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body).encode()
    try:
        response = urlopen(Request(base + path, payload, headers, method=method), timeout=10)
    except HTTPError as error:
        response = error
    with response:
        if response.status != status:
            raise RuntimeError(f"{path}: HTTP {response.status}, expected {status}")
        return json.load(response)


def login(base, account):
    return request(base, "/api/auth/login", body=account)["token"]


def wait_for_notification(base, user_id, reservation_id, event):
    for _ in range(25):
        rows = request(base, "/api/notifications")
        if any(row["user_id"] == user_id and row["type"] == event
               and f"#{reservation_id} " in row["message"] for row in rows):
            return
        time.sleep(1)
    raise RuntimeError(f"Missing event {event} for reservation {reservation_id}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:13007")
    parser.add_argument("--state", required=True, help="Local path to smoke-test account and booking")
    parser.add_argument("--after-restart", action="store_true")
    args = parser.parse_args()
    base = args.url.rstrip("/")
    request(base, "/health")

    if args.after_restart:
        with open(args.state) as file:
            state = json.load(file)
        account, booking_id = state["account"], state["booking_id"]
        token = login(base, account)
        profile = request(base, "/api/users/me", token=token)
        reservations = request(base, "/api/reservations/my", token=token)
        if not any(row["id"] == booking_id and row["status"] == "confirmed" for row in reservations):
            raise RuntimeError(f"Booking {booking_id} is missing after restart")
        wait_for_notification(base, profile["id"], booking_id, "reservation.created")
        request(base, f"/api/reservations/{booking_id}", token=token, method="DELETE")
        wait_for_notification(base, profile["id"], booking_id, "reservation.cancelled")
        print(f"Данные после пересоздания Pod сохранены. Бронь #{booking_id} отменена, событие обработано.")
        return

    with open(args.state, "x", opener=private_open) as file:
        account = {
            "email": f"lab7-{secrets.token_hex(8)}@example.test",
            "password": secrets.token_hex(24),
        }
        profile = request(base, "/api/auth/register", status=201,
                          body={**account, "full_name": "Lab 7 Smoke Test"})["user"]
        token = login(base, account)
        restaurants = request(base, "/api/restaurants")
        restaurant_id = restaurants[0]["id"]
        tables = request(base, f"/api/restaurants/{restaurant_id}/tables")
        date = datetime.now(timezone.utc) + timedelta(days=1, seconds=secrets.randbelow(86400))
        booking = {
            "restaurant_id": restaurant_id,
            "table_id": tables[0]["id"],
            "reservation_datetime": date.isoformat(timespec="seconds"),
            "guest_count": 1,
        }
        result = request(base, "/api/reservations", status=201, token=token, body=booking)
        booking_id = result["reservation"]["id"]
        json.dump({"account": account, "booking_id": booking_id}, file)
        request(base, "/api/reservations", status=409, token=token, body=booking)
        wait_for_notification(base, profile["id"], booking_id, "reservation.created")
        print(f"Каталог, регистрация и вход работают. Бронь #{booking_id}, повтор: HTTP 409, уведомление получено.")


def private_open(path, flags):
    import os
    return os.open(path, flags, 0o600)


if __name__ == "__main__":
    main()
