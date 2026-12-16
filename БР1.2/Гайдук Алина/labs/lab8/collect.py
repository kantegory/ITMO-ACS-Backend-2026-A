"""Сохранить измерения k6 и ряд каждой панели Grafana для одного прогона ЛР8."""

import argparse
import csv
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen


def utc(t):
    return t.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def samples(path, dest, run_id):
    # k6 пишет длительность HTTP и результат проверки в разные моменты.
    # Не объединяем их по времени при одновременных запросах нескольких VU.
    setup_end = cleanup_start = None
    attempted = confirmed = removed = requests = checks = 0
    with gzip.open(path, "rt", encoding="utf-8") as src, gzip.open(
        dest, "wt", encoding="utf-8", newline=""
    ) as out:
        rows = csv.writer(out, lineterminator="\n")
        rows.writerow(["utc", "scenario", "endpoint", "metric", "value", "status"])
        for line in src:
            point = json.loads(line)
            metric = point["metric"]
            if point["type"] != "Point" or metric not in {
                "http_req_duration", "operation_failed", "dropped_iterations"
            }:
                continue
            data = point["data"]
            tags = data["tags"]
            if tags.get("run_id") != run_id:
                raise ValueError("Идентификаторы прогона в JSON и журнале не совпадают.")
            time = datetime.fromisoformat(data["time"])
            phase = tags.get("phase")
            status = tags.get("status", "")
            if phase == "setup":
                if setup_end is None or time > setup_end:
                    setup_end = time
            elif phase == "cleanup":
                if cleanup_start is None or time < cleanup_start:
                    cleanup_start = time
                removed += tags.get("method") == "DELETE" and status == "204"
            elif phase == "workload" or metric == "dropped_iterations":
                requests += metric == "http_req_duration"
                checks += metric == "operation_failed"
                if metric == "http_req_duration" and tags.get("endpoint") == "comment":
                    attempted += 1
                    confirmed += status == "201"
                rows.writerow([utc(time), tags["scenario"], tags.get("endpoint", ""),
                               metric, data["value"], status])

    if not setup_end or not cleanup_start or not requests or requests != checks:
        raise ValueError("Неполный прогон. Проверьте setup, workload, проверки и cleanup.")
    # Сервис может сохранить запись, а затем вернуть 500 при получении автора.
    # Очистка ищет комментарии только по уникальной метке данного прогона.
    print(f"{run_id}  workload={requests}  comment_posts={attempted}  "
          f"http_201={confirmed}  deleted={removed}")
    if not confirmed <= removed <= attempted:
        raise ValueError("Число удалений не согласуется с числом POST и ответов 201.")
    if attempted != confirmed:
        print("Есть POST без ответа 201. Проверьте списки и счётчики после очистки.")
    return setup_end, cleanup_start


def grafana(dest, run_id, start, end, *, resources_only=False):
    dashboard = Path(__file__).parent / "monitoring" / "load.json"
    panels = json.loads(dashboard.read_text(encoding="utf-8"))["panels"]
    api = "http://127.0.0.1:13008/api/datasources/proxy/uid/recipehub-prometheus/api/v1/query_range"
    # Та же сетка 10 с для всех панелей. Не захватываем всплеск DELETE в teardown.
    first = (int(start.timestamp()) // 10 + 1) * 10
    last = int(end.timestamp()) // 10 * 10
    timestamps = range(first, last + 1, 10)
    columns = {"utc": [utc(datetime.fromtimestamp(t, timezone.utc)) for t in timestamps]}
    for panel in panels:
        if resources_only and panel["id"] not in (4, 5, 6, 7, 8, 9, 13, 14):
            continue
        expr = panel["targets"][0]["expr"]
        params = urlencode(dict(query=expr, start=first, end=last, step=10))
        with urlopen(f"{api}?{params}", timeout=15) as response:
            result = json.load(response)["data"]["result"]
        n = len(columns)
        for series in result:
            labels = series["metric"]
            if labels.get("run_id", run_id) != run_id:
                continue
            key = labels.get("pod") or labels.get("component") or labels.get("job")
            suffix = [key] if key else [
                labels[k] for k in ("scenario", "endpoint", "status") if k in labels
            ]
            name = ".".join([str(panel["id"]), *suffix])
            if name in columns:
                raise ValueError(f"Неоднозначный ряд {name}")
            points = dict(series["values"])
            columns[name] = [points.get(t, "") for t in timestamps]
        # k6 не создаёт dropped_iterations при отсутствии пропущенных итераций.
        if len(columns) == n and panel["id"] != 15:
            raise ValueError(f'Нет данных для панели {panel["title"]}')
    with dest.open("w", encoding="utf-8", newline="") as out:
        rows = csv.writer(out, lineterminator="\n")
        rows.writerow(columns)
        rows.writerows(zip(*columns.values()))
    print(f"{dest.name}  from={first * 1000}  to={last * 1000}  series={len(columns) - 1}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("log", type=Path, help="Сводка с первой строкой run_id=...")
    parser.add_argument("raw", type=Path, help="Вывод k6 -o json=...json.gz")
    parser.add_argument("--watch", type=Path, help="CSV watch.sh для отдельного графика до возврата к минимуму")
    args = parser.parse_args()
    key, _, run_id = args.log.read_text(encoding="utf-8-sig").splitlines()[0].partition("=")
    if key != "run_id" or not run_id:
        parser.error("В первой строке журнала должен быть run_id.")
    start, end = samples(args.raw, args.log.with_suffix(".k6.csv.gz"), run_id)
    grafana(args.log.with_suffix(".grafana.csv"), run_id, start, end)
    if args.watch:
        with args.watch.open(encoding="utf-8-sig") as src:
            events = list(csv.DictReader(src))
        bounds = []
        for kind in ("hpa", "deployment"):
            times = [datetime.fromisoformat(r["utc"]) for r in events if r["kind"] == kind]
            if not times or min(times) > start or max(times) < end:
                raise ValueError(f"Интервал наблюдения {kind} не покрывает весь прогон.")
            bounds.append(max(times))
        # Отдельная выгрузка включает очистку и простой. Для расчёта SLO она не используется.
        grafana(args.log.with_suffix(".recovery.csv"), run_id, start, min(bounds), resources_only=True)


if __name__ == "__main__":
    main()
