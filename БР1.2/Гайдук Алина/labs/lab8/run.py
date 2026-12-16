"""Запуск одного профиля ДЗ10 через локальные порты SSH-туннеля ЛР8."""

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.request import urlopen

LAB = Path(__file__).resolve().parent
SCRIPTS = LAB.parents[1] / "homeworks" / "hw10" / "load-tests"
GATEWAY = "http://127.0.0.1:18088"
PROM = "http://127.0.0.1:19098/api/v1"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("series", help="Каталог серии внутри evidence, например baseline")
    parser.add_argument("profile", choices=["verify", "smoke", "load", "stress"])
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", args.series):
        parser.error("Допустимы строчные латинские буквы, цифры, дефис и подчёркивание.")
    if not os.getenv("HW10_PASSWORD"):
        parser.error("Задайте HW10_PASSWORD для тестовых пользователей.")

    folder = LAB / "evidence" / args.series
    log = folder / f"{args.profile}.txt"
    if log.exists():
        parser.error(f"{log} уже существует. Выберите новое имя серии.")
    with urlopen(GATEWAY + "/healthz", timeout=6) as response:
        health = json.load(response)
    if health.get("service") != "gateway" or health.get("status") != "ok":
        raise SystemExit("Gateway не готов.")
    with urlopen(PROM + "/query?query=up", timeout=6) as response:
        targets = json.load(response)["data"]["result"]
    up = {t["metric"]["job"]: t["metric"] for t in targets if t["value"][1] == "1"}
    if not {"node", "cadvisor", "traefik"} <= up.keys() or up["node"].get("node") != "recipehub-hw8":
        raise SystemExit("Проверьте мониторинг и подключение к ВМ recipehub-hw8.")

    env = dict(os.environ, BASE_URL=GATEWAY, LOAD_SECONDS="600", NO_PROXY="127.0.0.1,localhost",
               K6_NO_USAGE_REPORT="true", K6_NO_COLOR="true",
               K6_SYSTEM_TAGS="scenario,name,method,status,check,expected_response",
               K6_PROMETHEUS_RW_SERVER_URL=PROM + "/write",
               K6_PROMETHEUS_RW_TREND_STATS="p(95),p(99)", K6_PROMETHEUS_RW_STALE_MARKERS="true")
    folder.mkdir(parents=True, exist_ok=True)
    start = datetime.now(timezone.utc)
    prefix = "base" if args.series == "baseline" else args.series
    run_id = f"{prefix}_{args.profile}_{start:%Y%m%dT%H%M%SZ}"
    raw = Path(tempfile.mkdtemp(prefix="recipehub-")) / f"{args.profile}.json.gz"
    print(f"JSON k6: {raw}", flush=True)
    command = ["k6", "run", "-q", "--no-usage-report", "--tag", f"run_id={run_id}",
               "-o", "experimental-prometheus-rw", "-o", f"json={raw}", args.profile + ".js"]
    with log.open("x", encoding="utf-8", newline="\n") as out:
        print(f"run_id={run_id}\nstart_utc={start.isoformat()}", file=out, flush=True)
        with subprocess.Popen(command, cwd=SCRIPTS, env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, encoding="utf-8") as process:
            for line in process.stdout:
                print(line.rstrip(), file=out, flush=True)
                print(line.rstrip(), flush=True)
        print(f"finish_utc={datetime.now(timezone.utc).isoformat()}", file=out)
        print(f"exit_code={process.returncode}", file=out)
    raise SystemExit(process.returncode)


if __name__ == "__main__":
    main()
