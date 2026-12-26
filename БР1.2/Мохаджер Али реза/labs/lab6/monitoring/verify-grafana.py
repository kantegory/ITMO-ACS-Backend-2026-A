"""Run on the Debian VM. Test both data sources through Grafana."""
from base64 import b64encode
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

password = Path("/root/lab6/grafana.env").read_text().strip().split("=", 1)[1]
token = b64encode(("admin:" + password).encode()).decode()

def get(path, **params):
    url = "http://127.0.0.1:3000/api/" + path
    if params:
        url += "?" + urlencode(params)
    req = Request(url, headers={"Authorization": "Basic " + token})
    with urlopen(req, timeout=15) as response:
        return json.load(response)

print("Grafana", get("health")["version"])
for uid in ("prometheus", "loki"):
    health = get("datasources/uid/" + uid + "/health")
    print(uid, health["status"], health["message"])
    assert health["status"] == "OK"
proxy = "datasources/proxy/uid/"
targets = get(proxy + "prometheus/api/v1/query", query="up")["data"]["result"]
print("Prometheus UP:", sum(t["value"][1] == "1" for t in targets), "/", len(targets))
logs = get(proxy + "loki/loki/api/v1/query_range",
           query='{service="api-gateway"} |= "lab6-grafana-test"', since="15m", limit=1)
print("Gateway log:", "FOUND" if logs["data"]["result"] else "NO RECENT TEST")
assert len(targets) >= 7 and all(t["value"][1] == "1" for t in targets)
assert logs["data"]["result"]
