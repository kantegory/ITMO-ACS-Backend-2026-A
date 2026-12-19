#!/usr/bin/env bash
set -euo pipefail

lab_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
base_url="${BASE_URL:-http://192.168.1.70}"
prometheus_url="http://127.0.0.1:19085"
dashboard_url="http://127.0.0.1:13085/d/stolik-lab8/lr8-e28094-nagruzka-i-masshtabirovanie?orgId=1&from=now-15m&to=now&refresh=5s&var-testid=lab8-demo"

curl -fsS --max-time 5 "$prometheus_url/-/ready" >/dev/null
curl -fsS --max-time 5 "$base_url/api/v1/catalog/restaurants/1" >/dev/null
docker image inspect grafana/k6:1.6.1 >/dev/null

env_file="$(mktemp)"
trap 'rm -f -- "$env_file"' EXIT

python3 - "$base_url" "$env_file" <<'PY'
import json
from pathlib import Path
import secrets
import sys
import urllib.request

base_url, env_file = sys.argv[1:]
email = f"k6-demo-{secrets.token_hex(8)}@example.test"
password = secrets.token_urlsafe(24)
payload = {
    "email": email,
    "password": password,
    "full_name": "k6 Demo Guest",
    "phone": "+70000000000",
}
request = urllib.request.Request(
    f"{base_url}/api/v1/auth/register",
    data=json.dumps(payload).encode(),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(request, timeout=10) as response:
    if response.status != 201:
        sys.exit(f"Регистрация тестового гостя вернула HTTP {response.status}")

Path(env_file).write_text(
    f"BASE_URL={base_url}\nTEST_EMAIL={email}\nTEST_PASSWORD={password}\n",
    encoding="utf-8",
)
PY

printf 'Grafana  %s\n' "$dashboard_url"
docker run --rm --network host --env-file "$env_file" \
  -e PROFILE=stress -e FAST_START=1 \
  -e "K6_PROMETHEUS_RW_SERVER_URL=$prometheus_url/api/v1/write" \
  -e 'K6_PROMETHEUS_RW_TREND_STATS=p(95),p(99)' \
  -v "$lab_dir/../hw-10:/work:ro" grafana/k6:1.6.1 \
  run -o experimental-prometheus-rw --tag testid=lab8-demo /work/load.js
