"""Сравнить постоянные ступени профилей ДЗ10 по архивам k6 и Grafana из ЛР8."""

import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime, timedelta
import gzip
from pathlib import Path
from statistics import mean, quantiles

EVIDENCE = Path(__file__).resolve().parent / "evidence"
BASELINE = (("baseline", "load"), ("baseline", "stress"))
OPERATIONS = ("search", "recipe", "dish_types", "posts", "login", "comment")


def write(path, rows):
    with path.open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def workload(path):
    stages = defaultdict(list)
    with gzip.open(path, "rt", encoding="utf-8") as src:
        for row in csv.DictReader(src):
            stage = row["scenario"]
            if stage == "steady" or stage.startswith("stress_"):
                stages[stage].append(row)
    return stages


def summarize(series, profile, windows, pods, requests, *, compare_hpa=False):
    root = EVIDENCE / series
    with (root / f"{profile}.grafana.csv").open(encoding="utf-8") as src:
        frames = [(datetime.fromisoformat(r["utc"]), r) for r in csv.DictReader(src)]
    stages = workload(root / f"{profile}.k6.csv.gz")
    expected = ["steady"] if profile == "load" else [f"stress_{n}" for n in (10, 20, 30, 40)]
    if set(expected) != stages.keys():
        raise ValueError(f"{series}/{profile} — неполный набор ступеней.")

    for stage in expected:
        seconds = 600 if stage == "steady" else 120
        target = 10 if stage == "steady" else int(stage.split("_")[1])
        key = dict(series=series, scenario=stage, target_rps=target)
        durations = defaultdict(list)
        checks, errors = Counter(), Counter()
        starts = []
        dropped = 0
        for row in stages[stage]:
            value = float(row["value"])
            if row["metric"] == "dropped_iterations":
                dropped += int(value)
                continue
            op = row["endpoint"]
            if row["metric"] == "http_req_duration":
                starts.append(datetime.fromisoformat(row["utc"]) - timedelta(milliseconds=value))
                durations[op].append(value)
                durations["all"].append(value)
            elif row["metric"] == "operation_failed":
                checks[op] += 1
                errors[op] += int(value)
        for op in OPERATIONS:
            if checks[op] != len(durations[op]) or checks[op] < 2:
                raise ValueError(f"Недостаточно проверок — {series}/{stage}/{op}")
        errors["all"] = sum(errors.values())
        for op in (*OPERATIONS, "all"):
            values = durations[op]
            p = quantiles(values, n=100, method="inclusive")
            requests.append(dict(**key, endpoint=op, requests=len(values),
                                 rps=round(len(values) / seconds, 3), errors=errors[op],
                                 failed_pct=round(100 * errors[op] / len(values), 3),
                                 p95_ms=round(p[94], 2), p99_ms=round(p[98], 2)))

        # Ориентир — первый HTTP-запрос ступени. Не удлиняем её из-за поздних ответов.
        # rate(...[1m]) требует 60 с без предыдущей нагрузки.
        start = min(starts)
        sample = [r for t, r in frames if 60 <= (t - start).total_seconds() < seconds]
        if len(sample) != (seconds - 60) // 10:
            raise ValueError(f"{series}/{stage} — нарушен шаг 10 с.")

        def values_of(column):
            return [float(r[column]) for r in sample]

        sources = [k for k in sample[0] if k.startswith("14.")]
        replicas = [k for k in sample[0] if k.startswith("6.")]
        if len(sources) != 3 or len(replicas) != 8 or "6.identity-service" not in replicas:
            raise ValueError("Для сравнения нужны три источника и восемь компонентов.")
        for column in sources + replicas:
            maximum = 3 if series in ("hpa", "hpa_repeat") and column == "6.identity-service" else 1
            if any(v not in range(1, maximum + 1) for v in values_of(column)):
                raise ValueError(f"{series}/{stage} — проверьте ряд {column}")
        windows.append(dict(**key, dropped=dropped, start_utc=sample[0]["utc"],
                            end_utc=sample[-1]["utc"], points=len(sample),
                            ingress_rps=round(mean(values_of("1")), 2),
                            ingress_mean_ms=round(mean(values_of("2")) * 1000, 2),
                            http_5xx_peak_pct=round(100 * max(values_of("3")), 3),
                            node_mean_mcpu=round(mean(values_of("4.node")), 2),
                            node_peak_mib=round(max(values_of("5.node")) / 2**20, 2)))
        if compare_hpa:
            counts = values_of("6.identity-service")
            identity = [k for k in sample[0] if k.startswith("7.identity-service-")]
            if not identity or any(not any(r[k] for k in identity) for r in sample):
                raise ValueError(f"{series}/{stage} — нет измерений CPU Identity")
            # Усредняем суммы в каждый момент, чтобы не складывать средние за разное время.
            totals = [sum(float(r[k]) for k in identity if r[k]) for r in sample]
            windows[-1].update(identity_pods_min=int(min(counts)), identity_pods_max=int(max(counts)),
                               identity_mean_mcpu=round(mean(totals), 2))
        for col in sample[0]:
            if not col.startswith("7."):
                continue
            pod = col[2:]
            # У подов, появившихся в середине прогона, ряд начинается с момента запуска.
            # До первых двух отсчётов счётчика rate ещё может отсутствовать.
            dynamic = series in ("hpa", "hpa_repeat") and pod.startswith("identity-service-")

            def observed(column):
                if dynamic:
                    return [float(r[column]) for r in sample if r[column]]
                return values_of(column)

            cpu = observed(col)
            if not cpu and dynamic:
                continue
            throttle = observed(f"9.{pod}")
            memory = observed(f"8.{pod}")
            oom = observed(f"13.{pod}")
            if not all((throttle, memory, oom)):
                raise ValueError(f"{series}/{stage} — неполные данные пода {pod}")
            pods.append(dict(**key, pod=pod, mean_mcpu=round(mean(cpu), 2),
                             peak_mcpu=round(max(cpu), 2),
                             peak_mib=round(max(memory) / 2**20, 2),
                             mean_throttled_pct=round(mean(throttle) * 100, 2),
                             peak_throttled_pct=round(max(throttle) * 100, 2),
                             peak_oom_1m=max(oom)))
            if compare_hpa:
                pods[-1].update(cpu_points=len(cpu), memory_points=len(memory),
                                throttle_points=len(throttle), oom_points=len(oom))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--tuned", action="store_true", help="Сравнить Load и Stress до и после тюнинга")
    group.add_argument("--hpa", action="store_true", help="Сравнить исходные прогоны, тюнинг и HPA")
    args = parser.parse_args()
    if args.tuned or args.hpa:
        output = EVIDENCE / ("hpa" if args.hpa else "tuned")
        runs = BASELINE + (("tuned", "load"), ("tuned", "stress"))
        if args.hpa:
            runs += (("hpa", "load"), ("hpa", "stress"))
            if (EVIDENCE / "hpa_repeat" / "stress.grafana.csv").exists():
                runs += (("hpa_repeat", "stress"),)
    else:
        output = EVIDENCE / "analysis"
        runs = BASELINE + (("identity370", "stress"),)
    windows, pods, requests = [], [], []
    for series, profile in runs:
        summarize(series, profile, windows, pods, requests, compare_hpa=args.hpa)
    output.mkdir(exist_ok=True)
    write(output / "windows.csv", windows)
    write(output / "pods.csv", pods)
    write(output / "requests.csv", requests)


if __name__ == "__main__":
    main()
