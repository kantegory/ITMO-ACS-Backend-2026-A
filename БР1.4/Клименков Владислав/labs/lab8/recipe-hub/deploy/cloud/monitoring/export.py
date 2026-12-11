#!/usr/bin/env python3
"""Выгрузить из Prometheus метрики прогона в CSV и сводку пиков.

    ./export.py --start 2026-12-06T14:04:20Z --end 2026-12-06T14:09:20Z \
                --out /tmp/run-baseline-before

Пишет в каталог:
    pods_cpu.csv, pods_mem.csv, throttling.csv, node_cpu.csv,
    node_mem.csv, replicas.csv, k6_p95.csv, k6_rps.csv, k6_errors.csv,
    summary.json  — пики CPU/памяти/троттлинга по подам и p95 по классам.

Требует только стандартную библиотеку Python 3.
"""

import argparse
import csv
import json
import os
import urllib.parse
import urllib.request

PROM = os.environ.get("PROM_URL", "http://127.0.0.1:9090")

NS = 'namespace="recipehub"'
POD_FILTER = f'{{{NS},container!="",container!="POD"}}'

QUERIES = {
    "pods_cpu": f'sum by (pod) (rate(container_cpu_usage_seconds_total{POD_FILTER}[1m]))',
    "pods_mem": f'sum by (pod) (container_memory_working_set_bytes{POD_FILTER})',
    "throttling": (
        f'sum by (pod) (rate(container_cpu_cfs_throttled_periods_total{POD_FILTER}[1m]))'
        f' / sum by (pod) (rate(container_cpu_cfs_periods_total{POD_FILTER}[1m]))'
    ),
    "node_cpu": 'sum by (node) (rate(container_cpu_usage_seconds_total{id="/",cpu="total"}[1m])) / 2',
    "node_mem": 'container_memory_working_set_bytes{id="/"}',
    # Число подов на деплоймент: сначала схлопываем до одного ряда на под
    # (cAdvisor плодит ряды при рестартах контейнера), затем считаем поды.
    "replicas": (
        'count by (deployment) (group by (deployment, pod) (label_replace('
        f'container_cpu_usage_seconds_total{{{NS},container!="",container!="POD",'
        'pod=~".+-[a-z0-9]{8,10}-[a-z0-9]{5}$"}, '
        '"deployment", "$1", "pod", "(.*)-[a-z0-9]{8,10}-[a-z0-9]{5}$")))'
    ),
    "k6_p95": '{__name__=~"k6_duration_.*_p95"}',
    "k6_rps": "sum(rate(k6_lt_requests_total[1m]))",
    "k6_errors": "max(k6_http_req_failed_rate)",
}


def query_range(expr, start, end, step="15s"):
    params = urllib.parse.urlencode(
        {"query": expr, "start": start, "end": end, "step": step}
    )
    with urllib.request.urlopen(f"{PROM}/api/v1/query_range?{params}", timeout=60) as fh:
        payload = json.load(fh)
    if payload["status"] != "success":
        raise RuntimeError(payload)
    return payload["data"]["result"]


def series_name(metric):
    for key in ("pod", "deployment", "node"):
        if key in metric:
            return metric[key]
    name = metric.get("__name__", "")
    return name.replace("k6_duration_", "").replace("_p95", "")


def to_csv(path, results):
    names, rows = [], {}
    for item in results:
        name = series_name(item["metric"])
        names.append(name)
        for ts, value in item["values"]:
            rows.setdefault(ts, {})[name] = value
    if not names:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("time\n")
        return
    names = sorted(set(names))
    with open(path, "w", encoding="utf-8", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["time"] + names)
        for ts in sorted(rows):
            writer.writerow([ts] + [rows[ts].get(n, "") for n in names])


def peaks(results):
    out = {}
    for item in results:
        name = series_name(item["metric"])
        values = [float(v) for _, v in item["values"]]
        if values:
            out[name] = {"peak": round(max(values), 4), "avg": round(sum(values) / len(values), 4)}
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--start", required=True)
    parser.add_argument("--end", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    os.makedirs(args.out, exist_ok=True)
    summary = {"start": args.start, "end": args.end, "queries": {}}

    for name, expr in QUERIES.items():
        results = query_range(expr, args.start, args.end)
        to_csv(os.path.join(args.out, f"{name}.csv"), results)
        summary["queries"][name] = peaks(results)

    with open(os.path.join(args.out, "summary.json"), "w", encoding="utf-8") as fh:
        json.dump(summary, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

    print(f"готово: {args.out}")
    for name, values in summary["queries"].items():
        top = sorted(values.items(), key=lambda kv: -kv[1]["peak"])[:4]
        print(f"  {name}: " + ", ".join(f"{k}={v['peak']}" for k, v in top))


if __name__ == "__main__":
    main()
