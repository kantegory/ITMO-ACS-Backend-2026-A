"""Проверка одноузлового стенда ЛР8. Только --install меняет кластер."""
import argparse
import json
from pathlib import Path
import subprocess
import time
from urllib.parse import quote

MONITORING = "recipehub-lab8"
CHART = Path(__file__).parent / "monitoring"
SERVICES = {"gateway", "identity-service", "recipe-service", "catalog-service",
            "blog-service", "engagement-service", "postgres", "rabbitmq"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--context", required=True)
    parser.add_argument("--namespace", required=True, choices=["recipehub-lab7", "recipehub-hw8"])
    parser.add_argument("--install", action="store_true")
    args = parser.parse_args()
    kube = ["kubectl", "--context", args.context]
    app = ["-n", args.namespace]

    def read(*command):
        return json.loads(subprocess.check_output([*kube, *command], timeout=30))

    nodes = read("get", "nodes", "-o", "json")["items"]
    if len(nodes) != 1:
        raise SystemExit("Ожидается одноузловой K3s.")
    node = nodes[0]
    name = node["metadata"]["name"]
    print(f"Context: {args.context}, node: {name}, application: {args.namespace}", flush=True)
    subprocess.run([*kube, "top", "nodes"], check=True)
    subprocess.run([*kube, *app, "top", "pods"], check=True)
    workloads = read(*app, "get", "deployments,statefulsets", "-o", "json")["items"]
    ready = {w["metadata"]["name"] for w in workloads
             if w["status"].get("readyReplicas", 0) == w["spec"].get("replicas", 1) > 0}
    if SERVICES - ready:
        raise SystemExit(f"Нет готовых реплик для всех компонентов: {sorted(SERVICES - ready)}")

    if args.install:
        node_ip = next(a["address"] for a in node["status"]["addresses"]
                       if a["type"] == "InternalIP")
        pods = read("get", "pods", "-n", "kube-system", "-l", "app.kubernetes.io/name=traefik",
                    "-o", "json")["items"]
        ips = [p["status"]["podIP"] for p in pods if not p["metadata"].get("deletionTimestamp")
               and any(c["type"] == "Ready" and c["status"] == "True"
                       for c in p["status"].get("conditions", []))]
        if len(ips) != 1:
            raise SystemExit("Нужен один готовый под Traefik.")
        values = (f"nodeName={name},nodeIP={node_ip},traefikIP={ips[0]},"
                  f"appNamespace={args.namespace}")
        subprocess.run(["helm", "lint", "--strict", str(CHART), "--set-string", values], check=True)
        subprocess.run(["helm", "upgrade", "--install", "lab8", str(CHART),
                        "--kube-context", args.context, "-n", MONITORING, "--create-namespace",
                        "--set-string", values, "--wait", "--timeout", "4m"], check=True)

    def grafana(path):
        return read("-n", MONITORING, "exec", "deploy/lab8", "-c", "prometheus", "--",
                    "wget", "-qO-", "http://127.0.0.1:3000/api/" + path)

    dashboard = grafana("dashboards/uid/recipehub-load")["dashboard"]
    print(f'Grafana: {dashboard["uid"]}, panels: {len(dashboard["panels"])}')
    # Проверяем путь через источник Grafana и фактические данные всех восьми компонентов.
    query = ('{__name__=~"up|node_cpu_usage_seconds_total|node_memory_working_set_bytes|'
             'traefik_service_requests_total"} or count by (component) '
             '(container_memory_working_set_bytes{namespace="' + args.namespace + '"})')
    for _ in range(10):
        result = grafana("datasources/proxy/uid/recipehub-prometheus/api/v1/query?query="
                         + quote(query, safe=""))["data"]["result"]
        labels = [r["metric"] for r in result]
        jobs = {r["metric"]["job"] for r in result
                if r["metric"].get("__name__") == "up" and float(r["value"][1]) == 1}
        metrics = {m.get("__name__") for m in labels}
        components = {m["component"] for m in labels if "component" in m}
        if ({"node", "cadvisor", "traefik"} <= jobs and SERVICES <= components
                and {"node_cpu_usage_seconds_total", "node_memory_working_set_bytes",
                     "traefik_service_requests_total"} <= metrics):
            print("Grafana: node, cAdvisor, Traefik OK. RecipeHub: 8/8 components.")
            return
        time.sleep(3)
    raise SystemExit(f"Проверьте доступность Ingress и адреса источников. "
                     f"Доступны {sorted(jobs)}, отсутствуют {sorted(SERVICES - components)}.")


if __name__ == "__main__":
    main()
