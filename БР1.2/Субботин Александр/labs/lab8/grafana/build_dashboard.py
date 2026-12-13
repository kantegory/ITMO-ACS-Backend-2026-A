"""Генерирует дашборд Grafana «ЛР8: нагрузка и автоскейлинг» (rental-load.json).

Источники: метрики ingress-nginx (RPS, задержки, коды ответа — то, что видит клиент),
cAdvisor (CPU/память контейнеров), kube-state-metrics (requests, HPA, готовые реплики).
"""
import json
import pathlib
import sys

DS = {"type": "prometheus", "uid": "prometheus"}
ING = 'ingress="rental"'
APP = 'namespace="rental", container!="", container!="POD"'
panels = []


def ts(title, targets, unit="short", x=0, y=0, w=12, h=8, desc="", stack=False, max_=None, thresholds=None, soft_max=None):
    fc = {"unit": unit, "custom": {"lineWidth": 2, "fillOpacity": 10 if not stack else 30,
                                   "stacking": {"mode": "normal" if stack else "none"},
                                   "showPoints": "never"}}
    if max_ is not None:
        fc["max"] = max_
    if soft_max is not None:
        fc["min"] = 0
        fc["custom"]["axisSoftMax"] = soft_max
    if thresholds:
        fc["custom"]["thresholdsStyle"] = {"mode": "dashed"}
        fc["thresholds"] = {"mode": "absolute", "steps": [{"color": "transparent", "value": None}] +
                            [{"color": "red", "value": t} for t in thresholds]}
    panels.append({
        "type": "timeseries", "title": title, "description": desc, "datasource": DS,
        "gridPos": {"x": x, "y": y, "w": w, "h": h},
        "fieldConfig": {"defaults": fc, "overrides": []},
        "options": {"legend": {"displayMode": "table", "placement": "right", "calcs": ["lastNotNull", "max"]},
                    "tooltip": {"mode": "multi", "sort": "desc"}},
        "targets": [{"datasource": DS, "refId": chr(65 + i), "expr": e, "legendFormat": l}
                    for i, (e, l) in enumerate(targets)],
    })


def row(title, y):
    panels.append({"type": "row", "title": title, "collapsed": False, "gridPos": {"x": 0, "y": y, "w": 24, "h": 1}})


row("Клиент (ingress-nginx)", 0)
ts("RPS по кодам ответа", [(f'sum by (status) (rate(nginx_ingress_controller_requests{{{ING}}}[$__rate_interval]))', "{{status}}")],
   "reqps", 0, 1, 12, 8, stack=True)
ts("Задержка (p50 / p95 / p99)", [
    (f'histogram_quantile({q}, sum by (le) (rate(nginx_ingress_controller_request_duration_seconds_bucket{{{ING}}}[$__rate_interval])))', n)
    for q, n in [("0.5", "p50"), ("0.95", "p95"), ("0.99", "p99")]], "s", 12, 1, 12, 8,
   desc="Полное время ответа через ingress. SLO (ДЗ10): чтение p95 < 200 мс, запись p95 < 400 мс", thresholds=[0.2, 0.4])
ts("Доля ошибок 5xx", [(f'(sum(rate(nginx_ingress_controller_requests{{{ING}, status=~"5.."}}[$__rate_interval])) or vector(0)) / sum(rate(nginx_ingress_controller_requests{{{ING}}}[$__rate_interval]))', "5xx")],
   "percentunit", 0, 9, 12, 7, desc="SLO: < 1%", thresholds=[0.01], soft_max=0.05)
ts("p95: полное время и ответ api-gateway", [
    (f'histogram_quantile(0.95, sum by (le) (rate(nginx_ingress_controller_request_duration_seconds_bucket{{{ING}}}[$__rate_interval])))', "полное (клиент)"),
    (f'histogram_quantile(0.95, sum by (le) (rate(nginx_ingress_controller_response_duration_seconds_bucket{{{ING}}}[$__rate_interval])))', "upstream (api-gateway)")],
   "s", 12, 9, 12, 7, desc="Разница — время внутри ingress-nginx (TLS, очередь)")

row("Ресурсы подов", 16)
ts("CPU по сервисам (ядра)", [(f'sum by (container) (rate(container_cpu_usage_seconds_total{{{APP}}}[$__rate_interval]))', "{{container}}")],
   "short", 0, 17, 12, 8, stack=True)
ts("CPU / requests (то, что видит HPA)", [
    (f'sum by (container) (rate(container_cpu_usage_seconds_total{{{APP}}}[$__rate_interval])) / sum by (container) (kube_pod_container_resource_requests{{namespace="rental", resource="cpu"}})', "{{container}}")],
   "percentunit", 12, 17, 12, 8, desc="Средняя загрузка CPU относительно requests; цель HPA — 70%", thresholds=[0.7])
ts("Троттлинг CPU (доля периодов)", [
    (f'sum by (container) (rate(container_cpu_cfs_throttled_periods_total{{{APP}}}[$__rate_interval])) / sum by (container) (rate(container_cpu_cfs_periods_total{{{APP}}}[$__rate_interval]))', "{{container}}")],
   "percentunit", 0, 25, 12, 8, desc="Контейнер упирается в limits.cpu — растут задержки", max_=1)
ts("Память (working set, самый «тяжёлый» под)", [(f'max by (container) (container_memory_working_set_bytes{{{APP}}})', "{{container}}")],
   "bytes", 12, 25, 12, 8, desc="Максимум по подам — сравнивается с limits.memory одного пода")

row("Масштабирование", 33)
ts("Реплики (HPA: текущие / желаемые)", [
    ('kube_horizontalpodautoscaler_status_current_replicas{namespace="rental"}', "{{horizontalpodautoscaler}} текущие"),
    ('kube_horizontalpodautoscaler_status_desired_replicas{namespace="rental"}', "{{horizontalpodautoscaler}} желаемые")],
   "short", 0, 34, 12, 8)
ts("Готовые реплики Deployment", [('kube_deployment_status_replicas_available{namespace="rental"}', "{{deployment}}")],
   "short", 12, 34, 12, 8)

dash = {
    "uid": "rental-load", "title": "ЛР8: нагрузка и автоскейлинг", "tags": ["rental", "lab8"],
    "timezone": "browser", "schemaVersion": 39, "refresh": "10s",
    "time": {"from": "now-30m", "to": "now"}, "panels": panels,
    "templating": {"list": []}, "annotations": {"list": []},
}
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "rental-load.json")
out.write_text(json.dumps(dash, ensure_ascii=False, indent=2))
print(f"written {out}: {len(panels)} panels")
