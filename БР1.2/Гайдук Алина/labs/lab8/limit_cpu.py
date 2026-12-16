"""Краткий опыт на ВМ ЛР8. Без --apply выполняется только серверная проверка."""

import argparse
from datetime import datetime, timezone
import json
import select
import signal
import subprocess
import sys
import time


def kube(*args):
    return subprocess.check_output(
        ["sudo", "-n", "k3s", "kubectl", "-n", "recipehub-hw8", *args],
        timeout=15, text=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    pods = json.loads(kube("get", "pods", "-o", "json"))["items"]
    matches = [p for p in pods if p["metadata"]["name"].startswith("identity-service-")]
    if len(matches) != 1 or json.loads(kube("get", "hpa", "-o", "json"))["items"]:
        raise SystemExit("Нужна одна реплика Identity без HPA.")
    pod = matches[0]
    name, uid = (pod["metadata"][k] for k in ("name", "uid"))
    container, = pod["spec"]["containers"]
    original = {"requests": {"cpu": "50m", "memory": "64Mi"},
                "limits": {"cpu": "500m", "memory": "256Mi"}}
    if (pod["spec"]["nodeName"] != "recipehub-hw8" or container["name"] != "app"
            or container["resources"] != original or container.get("resizePolicy")):
        raise SystemExit("Исходная конфигурация изменилась.")

    def patch(old, new, *options):
        path = "/spec/containers/0/resources/limits/cpu"
        ops = [{"op": "test", "path": "/metadata/uid", "value": uid},
               {"op": "test", "path": path, "value": old},
               {"op": "replace", "path": path, "value": new}]
        return kube("patch", "pod", name, "--subresource=resize", "--type=json",
                    "-p", json.dumps(ops), *options)

    def verify(expected):
        for _ in range(20):
            current = json.loads(kube("get", "pod", name, "-o", "json"))
            if current["metadata"]["uid"] != uid:
                raise RuntimeError("Под заменён.")
            status = current["status"]["containerStatuses"][0]
            resources = status.get("resources", {})
            if status["ready"] and resources.get("limits", {}).get("cpu") == expected:
                print(datetime.now(timezone.utc).isoformat(), name, "ready",
                      "restarts", status["restartCount"], json.dumps(resources), flush=True)
                return
            time.sleep(1)
        raise RuntimeError(f"Фактический лимит {expected} не подтверждён.")

    verify("500m")
    print(patch("500m", "370m", "--dry-run=server").strip())
    if not args.apply:
        return
    if not sys.stdin.isatty():
        raise SystemExit("Для опыта нужен интерактивный терминал.")

    def stop(*_):
        raise SystemExit("Остановка опыта")

    for sig in (signal.SIGHUP, signal.SIGTERM):
        signal.signal(sig, stop)
    try:
        patch("500m", "370m")
        verify("370m")
        print("Для возврата 500m нажмите Enter. Автовозврат через 12 минут.", flush=True)
        select.select([sys.stdin], [], [], 720)
    finally:
        for sig in (signal.SIGHUP, signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, signal.SIG_IGN)
        current = json.loads(kube("get", "pod", name, "-o", "json"))
        if current["spec"]["containers"][0]["resources"]["limits"]["cpu"] == "370m":
            patch("370m", "500m")
        verify("500m")


if __name__ == "__main__":
    main()
