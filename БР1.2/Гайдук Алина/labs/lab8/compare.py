"""Сравнить ступени Stress, используя CSV из analyze.py. Требуется matplotlib."""

import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.ticker import FixedLocator, FuncFormatter


EVIDENCE = Path(__file__).resolve().parent / "evidence"
LOADS = [10, 20, 30, 40]
SERIES = [
    ("baseline", "Исходный лимит 500m", "#12648B", "o"),
    ("identity370", "Временный лимит 370m", "#C64F22", "D"),
]


def read(path):
    with path.open(encoding="utf-8") as src:
        return {(r["series"], int(r["target_rps"])): r for r in csv.DictReader(src)
                if r["scenario"].startswith("stress_") and
                (r.get("endpoint") == "login" or r.get("pod", "").startswith("identity-service-"))}


def number(n):
    return f"{n:,.0f}".replace(",", " ")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tuned", action="store_true", help="Сравнить Stress до и после тюнинга")
    tuned = parser.parse_args().tuned
    data = EVIDENCE / ("tuned" if tuned else "analysis")
    series = [
        ("baseline", "До настройки · Identity 500m", "#12648B", "o"),
        ("tuned", "После настройки · Identity 1 CPU", "#A74C16", "D"),
    ] if tuned else SERIES
    pods, requests = read(data / "pods.csv"), read(data / "requests.csv")
    panels = [
        (pods, "mean_mcpu", "Загрузка CPU Identity, mCPU", None),
        (pods, "mean_throttled_pct", "Периоды с ограничением CPU, %", None),
        (requests, "p95_ms", "Вход в аккаунт · p95, мс", 400),
        (requests, "p99_ms", "Вход в аккаунт · p99, мс", 800),
    ]
    text, muted, gray = "#142F41", "#536776", "#DCE4E9"
    fig, axes = plt.subplots(2, 2, figsize=(12.8, 8.3), dpi=165)
    fig.subplots_adjust(left=.077, right=.985, bottom=.125, top=.794, wspace=.215, hspace=.45)
    heading = "Вход до и после настройки ресурсов" if tuned else "Влияние лимита CPU на вход в аккаунт"
    fig.text(.028, .925, f"RecipeHub  /  {heading}",
             fontsize=21, weight="bold", color=text)
    fig.text(.03, .873, "По оси X — заданная нагрузка   ·   2 минуты на ступень   ·   10 % запросов на вход",
             fontsize=12, color=muted)
    for ax, (source, field, title, threshold) in zip(axes.flat, panels):
        ax.set_title(title, fontsize=13, weight="bold", color=text, loc="left", pad=12)
        ax.set_axisbelow(True)
        ax.grid(axis="y", color=gray, linewidth=.8)
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0, pad=6, labelsize=10, colors=muted)
        ax.set_xticks(LOADS, [f"{n} RPS" for n in LOADS])
        ax.set_xlim(8.7, 46)
        maximum = threshold or 0
        for key, label, color, marker in series:
            values = [float(source[key, x][field]) for x in LOADS]
            maximum = max(maximum, *values)
            ax.plot(LOADS, values, color=color, label=label, linewidth=2.4,
                    marker=marker, markersize=7, markeredgecolor="white")
            dy = 0
            if field == "mean_mcpu":
                other = series[1][0]
                baseline_on_top = float(source["baseline", 40][field]) >= float(source[other, 40][field])
                dy = 8 if (key == "baseline") == baseline_on_top else -9
            value = f"{values[-1]:.1f}".replace(".", ",") if not threshold else number(values[-1])
            ax.annotate(value, (40, values[-1]), xytext=(10, dy), textcoords="offset points",
                        fontsize=11, weight="bold", color=color, va="center")
        if threshold:
            ax.axhline(threshold, color=muted, linewidth=1.2, linestyle=(0, (4, 4)))
            ax.annotate(f"Порог {threshold} мс", (10, threshold), xytext=(0, 5),
                        textcoords="offset points", color=muted, fontsize=10)
        if threshold and maximum > 1400:
            ax.set_yscale("log")
            ax.set_ylim(80, maximum * 1.35)
            ticks = [x for x in (100, 200, 400, 800, 1600, 3200, 6400, 12800) if x <= maximum * 1.3]
            ax.yaxis.set_major_locator(FixedLocator(ticks))
            ax.yaxis.set_minor_locator(FixedLocator([]))
            ax.yaxis.set_major_formatter(FuncFormatter(lambda x, _: number(x)))
            ax.text(.99, 1.07, "Лог. шкала", ha="right", color=muted,
                    transform=ax.transAxes, fontsize=9)
        else:
            ax.set_ylim(0, 100 if field == "mean_throttled_pct" else maximum * 1.18)
    handles, labels = axes[0, 0].get_legend_handles_labels()
    fig.legend(handles, labels, loc="lower center", ncol=2, bbox_to_anchor=(.5, .012),
               frameon=False, labelcolor=text, fontsize=12, columnspacing=3.5)
    fig.savefig(data / "comparison.png", facecolor="white")
    plt.close(fig)


if __name__ == "__main__":
    main()
