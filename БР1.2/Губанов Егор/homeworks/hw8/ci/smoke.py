import json
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

API = "http://127.0.0.1:3000/api/v1"


def call(path, *, expected=200, data=None, token=None):
    headers = {"Accept": "application/json"}
    payload = None
    if data is not None:
        payload = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"

    request = Request(API + path, data=payload, headers=headers)
    try:
        response = urlopen(request, timeout=5)
    except HTTPError as error:
        response = error
    except (URLError, TimeoutError) as error:
        raise RuntimeError(f"Запрос к {path} не прошёл. {error}") from error

    with response:
        status = response.getcode()
        if status != expected:
            raise RuntimeError(f"{path} вернул HTTP {status}, ожидался HTTP {expected}.")
        print(f"{request.get_method()} {path} — HTTP {status}", flush=True)
        if status == 401:
            return None
        try:
            return json.load(response)
        except json.JSONDecodeError as error:
            raise RuntimeError(f"{path} вернул некорректный JSON.") from error


def wait_for_catalog():
    for attempt in range(24):
        try:
            properties = call("/property-types/")
        except RuntimeError as error:
            if attempt == 23:
                raise RuntimeError(f"Не дождались запуска каталога. {error}") from error
            time.sleep(3)
            continue

        if not isinstance(properties, list) or not properties:
            raise RuntimeError("Каталог вернул пустой или неверный список типов недвижимости.")
        return


def main():
    wait_for_catalog()
    call("/me/", expected=401)

    credentials = {
        "email": f"hw8-{uuid4().hex}@example.test",
        "password": "ci-only-test-password",
    }
    call("/auth/register/", data={
        **credentials,
        "first_name": "CI",
        "last_name": "Example",
        "role": "TENANT",
    })
    session = call("/auth/login/", data=credentials)
    if not isinstance(session, dict) or not session.get("access_token"):
        raise RuntimeError("После входа не получен токен доступа.")

    profile = call("/me/", token=session["access_token"])
    if not isinstance(profile, dict) or profile.get("email") != credentials["email"]:
        raise RuntimeError("Адрес в профиле не совпадает с адресом тестового пользователя.")


if __name__ == "__main__":
    main()