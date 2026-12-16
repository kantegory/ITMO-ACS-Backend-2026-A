"""Сравнить задержки отдельных запросов на ступени 40 RPS по архивам k6."""

import csv
from datetime import datetime, timedelta
import gzip
from pathlib import Path
from statistics import quantiles

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FixedLocator, FuncFormatter, NullLocator


ROOT = Path(__file__).resolve().parent / "evidence"


def points(series):
    with gzip.open(ROOT / series / "stress.k6.csv.gz", "rt", encoding="utf-8") as src:
        rows = [(datetime.fromisoformat(r["utc"]), float(r["value"])) for r in csv.DictReader(src)
                if r["metric"] == "http_req_duration" and r["scenario"] == "stress_40"]
    start = min(t - timedelta(milliseconds=v) for t, v in rows)
    return [(t - start).total_seconds() for t, _ in rows], [v for _, v in rows], start


def draw():
    series = [("baseline", "Исходная конфигурация"), ("tuned", "После настройки ресурсов"),
              ("hpa", "HPA · с диагностикой"), ("hpa_repeat", "HPA · контрольный прогон")]
    data = [(key, title, *points(key)) for key, title in series]
    log = (ROOT / "hpa" / "events-at-peak.txt").read_text(encoding="utf-8-sig")
    check = datetime.fromisoformat(log.splitlines()[0])
    ink, gray = "#122F42", "#4A6374"
    fig, axes = plt.subplots(2, 2, figsize=(13.8, 8.3), dpi=156, sharex=True, sharey=True)
    fig.subplots_adjust(left=.073, right=.975, top=.79, bottom=.125, wspace=.12, hspace=.45)
    fig.text(.038, .927, "RecipeHub  /  Время ответа на ступени 40 RPS", fontsize=21,
             color=ink, weight="bold")
    fig.text(.04, .872, "Каждая точка — один ответ k6   ·   2 минуты на прогон   ·   логарифмическая шкала времени ответа",
             fontsize=11.5, color=gray)
    for ax, (key, title, times, values, start) in zip(axes.flat, data):
        ax.set_title(title, fontsize=12.5, weight="bold", color=ink, loc="left", pad=12)
        p99 = quantiles(values, n=100, method="inclusive")[98]
        ax.set_title(f"p99   {p99:.2f} мс".replace(".", ","), fontsize=11.5, color=gray, loc="right", pad=12)
        ax.set_yscale("log")
        ax.set_axisbelow(True)
        ax.spines[:].set_visible(False)
        ax.grid(axis="y", color="#D8E2E9", lw=.65)
        ax.tick_params(length=0, pad=6, labelsize=10, colors=gray)
        ax.scatter(times, values, s=5, alpha=.45, marker="o", color="#126B8B", edgecolors="none")
        if key == "hpa":
            t = (check - start).total_seconds()
            ax.axvline(t, color="#B9470C", linestyle="--", lw=1.5)
            ax.text(t - 3, 840, "Начало чтения журналов", ha="right", color="#A64112", fontsize=10)
        ax.set_xticks(range(0, 121, 20))
    ax.set_xlim(-1, max(121, max(max(x) for _, _, x, _, _ in data) + 1))
    ax.set_ylim(min(min(y) for _, _, _, y, _ in data) * .85, max(max(y) for _, _, _, y, _ in data) * 1.25)
    ax.yaxis.set_major_locator(FixedLocator([10, 20, 50, 100, 200, 500, 1000, 2000]))
    ax.yaxis.set_minor_locator(NullLocator())
    ax.yaxis.set_major_formatter(FuncFormatter(lambda n, _: f"{n:g}"))
    fig.text(.012, .46, "Время ответа, мс", fontsize=11, rotation=90, va="center", color=gray)
    fig.text(.52, .042, "Момент получения ответа от начала ступени, с", ha="center", fontsize=11, color=gray)
    fig.savefig(ROOT / "hpa" / "latency.png", facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    draw()
