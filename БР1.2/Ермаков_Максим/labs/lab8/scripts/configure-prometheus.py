#!/usr/bin/env python3
"""Run on the K3s host after applying monitoring-access.yaml."""
import json
from pathlib import Path
import subprocess

NAMESPACE = "lab7"
JOBS = Path(__file__).resolve().parents[1] / "k8s" / "prometheus-jobs.yaml"
MARKER = "# BEGIN LAB8 SCRAPES"

def kubectl(*args):
    return subprocess.check_output(["kubectl", "-n", NAMESPACE, *args], text=True)

nodes = json.loads(kubectl("get", "nodes", "-o", "json"))["items"]
if len(nodes) != 1:
    raise SystemExit("This configuration expects the single Lab 7 node")
address = next(item["address"] for item in nodes[0]["status"]["addresses"] if item["type"] == "InternalIP")
jobs = JOBS.read_text().replace("NODE_ADDRESS", address)
config = json.loads(kubectl("get", "configmap", "lab7-monitoring", "-o", "json"))
previous = config["data"]["prometheus.yml"].split(MARKER, 1)[0].rstrip()
new_config = previous + "\n" + MARKER + "\n" + jobs

deploy = json.loads(kubectl("get", "deployment", "prometheus", "-o", "json"))
container = deploy["spec"]["template"]["spec"]["containers"][0]
args = [arg for arg in container["args"] if not arg.startswith("--storage.tsdb.retention.time=")]
args = [arg for arg in args if arg != "--web.enable-remote-write-receiver"]
args.extend(["--storage.tsdb.retention.time=7d", "--web.enable-remote-write-receiver"])

print(kubectl("patch", "configmap", "lab7-monitoring", "--type=merge",
              "-p", json.dumps({"data": {"prometheus.yml": new_config}})).strip())
print(kubectl("patch", "deployment", "prometheus", "--type=strategic", "-p", json.dumps({
    "spec": {"template": {"spec": {
        "serviceAccountName": "lab8-prometheus", "automountServiceAccountToken": True,
        "containers": [{"name": container["name"], "args": args}],
    }}},
})).strip())
