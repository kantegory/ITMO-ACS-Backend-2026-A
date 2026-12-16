"""Показать масштабирование Identity по событиям Kubernetes и измерениям k6 и Grafana."""

import argparse
import csv
from datetime import datetime, timedelta
import gzip
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import MaxNLocator


EVIDENCE = Path(__file__).resolve().parent / "evidence"


def read(path):
    with path.open(encoding="utf-8-sig") as src:
        return list(csv.DictReader(src))


def when(row):
    return datetime.fromisoformat(row["utc"])


def steps(events):
    """Время от изменения spec.replicas до соответствующего readyReplicas."""
    target = previous_ready = None
    change = None
    result = []
    for row in events:
        if row["kind"] != "deployment":
            continue
        desired = int(row["desired"])
        ready = int(row["ready"] or 0)
        if target is not None and target != desired:
            if change:
                change["outcome"] = "superseded"
            change = dict(requested_utc=row["utc"], previous=target, desired=desired,
                          ready_utc="", delay_s="", outcome="pending")
            result.append(change)
        target = desired
        if change and ready == desired:
            gap = when(row) - datetime.fromisoformat(change["requested_utc"])
            change.update(ready_utc=row["utc"], delay_s=round(gap.total_seconds(), 3),
                          outcome="ready")
            change = None
        previous_ready = ready
    if not result or previous_ready != 1 or target != 1:
        raise ValueError("Нет изменений числа реплик или не зафиксирован возврат к одной реплике.")
    return result


def draw(series):
    root = EVIDENCE / series
    watch = sorted(read(root / "stress-watch.csv"), key=when)
    graph = read(root / "stress.recovery.csv")
    changes = steps(watch)
    with (root / "changes.csv").open("w", encoding="utf-8", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=changes[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(changes)
    with gzip.open(root / "stress.k6.csv.gz", "rt", encoding="utf-8") as src:
        starts = [when(r) - timedelta(milliseconds=float(r["value"])) for r in csv.DictReader(src)
                  if r["metric"] == "http_req_duration"]
    start = min(starts)

    def seconds(r):
        return (when(r) - start).total_seconds()

    end = int(seconds(graph[-1]))
    if end <= 540:
        raise ValueError("График не охватывает период после нагрузки.")
    events = [r for r in watch if r["kind"] == "hpa" and r["cpu_pct"]]
    deployments = [r for r in watch if r["kind"] == "deployment"]
    ink, gray = "#122F42", "#4A6374"
    blue, orange, teal = "#166493", "#BD4A16", "#107C6B"
    fig, axes = plt.subplots(3, 1, figsize=(13.8, 8.3), dpi=156, sharex=True,
                             gridspec_kw={"height_ratios": [1, 1, 1.15]})
    fig.subplots_adjust(left=.077, right=.97, top=.818, bottom=.131, hspace=.51)
    fig.text(.038, .936, "RecipeHub  /  Масштабирование Identity", color=ink,
             fontsize=22, weight="bold")
    label = "Контрольный Stress" if series == "hpa_repeat" else "Stress"
    fig.text(.04, .884, f"{label}    ·    1–3 реплики    ·    запрос CPU 250m на под    ·    стабилизация при снижении 90 с",
             fontsize=12, color=gray)
    for ax in axes:
        ax.set_axisbelow(True)
        ax.spines[:].set_visible(False)
        ax.grid(axis="y", color="#D8E2E9", linewidth=.7)
        ax.tick_params(length=0, pad=7, labelsize=10, colors=gray)
        ax.set_xlim(0, end)
        ax.set_xticks(range(0, end + 1, 60), [f"{i}:00" for i in range(end // 60 + 1)])
        for t in (120, 240, 360, 480, 540):
            ax.axvline(t, color="#B5C5CE", lw=.9, ls="--")
        ax.axvspan(540, end, color="#EFF4F7", zorder=-2)

    def title(ax, label):
        ax.set_title(label, fontsize=13, weight="bold", color=ink, loc="left", pad=10)

    title(axes[0], "Запросы k6 за каждые 10 с, RPS")
    bins = [0] * 54
    for t in starts:
        i = int((t - start).total_seconds() // 10)
        if 0 <= i < len(bins):
            bins[i] += 1
    axes[0].stairs([n / 10 for n in bins], range(0, 541, 10), color=blue, lw=2.2)
    axes[0].set(ylim=(0, 47), yticks=[0, 10, 20, 30, 40])
    axes[0].text((540 + end) / 2, 22, "Очистка данных\nи простой", ha="center",
                 va="center", color=gray, fontsize=11)

    title(axes[1], "Средняя загрузка CPU пода по данным HPA, % от запроса")
    axes[1].step([seconds(r) for r in events], [int(r["cpu_pct"]) for r in events],
                 where="post", color=teal, lw=2.2)
    axes[1].axhline(60, lw=1.5, color=orange, ls="--")
    axes[1].text(end - 8, 62, "Цель 60 %", ha="right", va="bottom", color=orange)
    axes[1].set_ylim(0, max(90, max(int(r["cpu_pct"]) for r in events) * 1.15))
    axes[1].yaxis.set_major_locator(MaxNLocator(5, integer=True))

    title(axes[2], "Число реплик Identity")
    for records, column, label, color, width, style in (
        (graph, "6.identity-service", "Поды в Grafana", "#90BDB3", 6, "-"),
        (deployments, "ready", "Готово в Kubernetes", blue, 2.7, "-"),
        (deployments, "desired", "Задано в Deployment", orange, 1.8, "--"),
    ):
        axes[2].step([seconds(r) for r in records], [int(r[column] or 0) for r in records],
                     where="post", color=color, lw=width, ls=style, label=label)
    axes[2].set(ylim=(.6, 3.4), yticks=[1, 2, 3])
    axes[2].legend(loc="lower right", bbox_to_anchor=(1, 1.005), frameon=False,
                   fontsize=10, ncol=3, labelcolor=ink, handlelength=2.5)
    axes[2].set_xlabel("Время от первого рабочего запроса, мин:с", color=gray, fontsize=11, labelpad=10)
    fig.savefig(root / "scaling.png", facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--series", default="hpa", choices=["hpa", "hpa_repeat"])
    draw(parser.parse_args().series)
