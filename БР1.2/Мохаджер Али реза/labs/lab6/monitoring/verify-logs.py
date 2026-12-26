"""Compare active Docker containers with Loki log streams for the last day."""
import json
import subprocess
import time
from urllib.parse import urlencode
from urllib.request import urlopen

base = "http://127.0.0.1:3100"
def get(path, params):
    with urlopen(base + "/loki/api/v1/" + path + "?" + urlencode(params), timeout=15) as response:
        return json.load(response)["data"]

with urlopen(base + "/ready", timeout=5) as response:
    print("Loki:", response.read().decode().strip())
now = time.time_ns()
period = {"start": now - 86400 * 10**9, "end": now}
active = set(subprocess.check_output(
    ["docker", "ps", "--format", "{{.Names}}"], text=True).splitlines())
streams = get("series", {"match[]": '{container=~".+"}', **period})
seen = {s["container"] for s in streams}
print("Labels:", ", ".join(sorted(set().union(*streams))))
for name in sorted(active):
    print("OK     " if name in seen else "NO LOG ", name)
print("Containers with logs:", len(active & seen), "/", len(active))
result = get("query_range", {"query": '{service="api-gateway"} |= "lab6-log-test"',
                             "limit": 1, **period})
print("Gateway test:", "FOUND" if result["result"] else "NO RECENT TEST")
if active - seen or not active:
    raise SystemExit(1)
