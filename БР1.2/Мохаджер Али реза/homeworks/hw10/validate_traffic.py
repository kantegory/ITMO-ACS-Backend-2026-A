"""Offline validation against HW9 sources and the public OpenAPI contract."""
import json
from collections import Counter
from pathlib import Path
import yaml

root = Path(__file__).resolve().parent
hw9 = root.parent / "hw9"
model = json.loads((root / "traffic.json").read_text("utf8"))
routes = json.loads((hw9 / "endpoints.json").read_text("utf8"))["routes"]
services = {(r["method"], r["openapi"]): r["service"].removesuffix("-service")
            for r in routes if r["scope"] == "api"}
paths = yaml.safe_load((hw9 / "docs/api/public.yaml").read_text("utf8"))["paths"]
totals, methods, counts = Counter(), Counter(), Counter()
if model["baseUrl"] != "http://127.0.0.1:18929":
    raise ValueError("Only the local HW9 demo is allowed")
for journey in model["journeys"]:
    runs = journey["runs"]
    if type(runs) is not int or runs < 1 or not journey["steps"]:
        raise ValueError(journey["name"])
    for step in journey["steps"]:
        method, suffix = step.split()
        path = model["prefix"] + suffix
        service = services[method, path]
        op = paths[path][method.lower()]
        codes = [str(c) for c in op["responses"] if str(c).startswith("2")]
        if not codes:
            raise ValueError(step)
        totals[service] += runs
        methods[method] += runs
        counts[service, step, "JWT" if op.get("security") else "Без JWT", "/".join(codes)] += runs
if totals != model["requestsPer100"] or sum(totals.values()) != 100 or methods["GET"] != 75:
    raise ValueError((totals, methods))
print("| Сервис | Метод и путь | Доступ | HTTP | Запросов из 100 |")
print("|---|---|---|---:|---:|")
for (service, step, auth, code), n in sorted(counts.items()):
    print(f"| {service} | `{step}` | {auth} | {code} | {n} |")
print(f"\nВсего операций — {len(counts)}. " + ", ".join(f"{m} — {n}" for m,n in sorted(methods.items())) + ".")
