#!/usr/bin/env bash
# Перегенерировать file_sd-таргеты Prometheus по текущему списку узлов.
#
# Вызывать после `kubectl get nodes` (и повторно, если Cluster Autoscaler
# добавил узел). Prometheus перечитывает файлы сам, перезапуск не нужен.

set -euo pipefail

MON_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGETS_DIR="$MON_DIR/.run/targets"
PROXY_ADDR="${PROXY_ADDR:-127.0.0.1:8001}"

mkdir -p "$TARGETS_DIR"

nodes="$(kubectl get nodes -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')"
[ -n "$nodes" ] || { echo "нет узлов — стенд не поднят?" >&2; exit 1; }

NODES="$nodes" python3 - "$PROXY_ADDR" "$TARGETS_DIR" <<'PY'
import json
import os
import sys

proxy, targets_dir = sys.argv[1], sys.argv[2]
nodes = [line.strip() for line in os.environ["NODES"].splitlines() if line.strip()]

for kind, suffix in (("cadvisor", "/metrics/cadvisor"), ("kubelet", "/metrics")):
    entries = [
        {
            "targets": [proxy],
            "labels": {
                "node": node,
                "instance": node,
                "metrics_path": f"/api/v1/nodes/{node}/proxy{suffix}",
            },
        }
        for node in nodes
    ]
    with open(f"{targets_dir}/{kind}.json", "w", encoding="utf-8") as fh:
        json.dump(entries, fh, ensure_ascii=False, indent=2)
        fh.write("\n")

print(f"таргеты обновлены: {len(nodes)} узел(ов) -> {targets_dir}")
PY
