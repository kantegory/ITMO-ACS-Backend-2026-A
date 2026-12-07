#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
    printf 'Usage: %s <kubectl-context>\n' "$0" >&2
    exit 2
fi

context=$1
namespace=recipehub-lab7
lab_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source_dir="$lab_dir/../lab6"
kubectl_cmd=(kubectl --context "$context" --namespace "$namespace")
"${kubectl_cmd[@]}" get deployment gateway -o name >/dev/null

umask 077
temp_dir=$(mktemp -d)
trap 'rm -f -- "$temp_dir"/*.yml "$temp_dir"/*.json "$temp_dir/grafana-password"; rmdir -- "$temp_dir"' EXIT

if [[ -z "$("${kubectl_cmd[@]}" get secret recipehub-grafana --ignore-not-found -o name)" ]]; then
    printf '%s' "$(openssl rand -hex 24)" > "$temp_dir/grafana-password"
    "${kubectl_cmd[@]}" create secret generic recipehub-grafana \
        --from-file="password=$temp_dir/grafana-password"
fi

sed -e 's|/etc/prometheus/availability.yml|/etc/recipehub-monitoring/prometheus/availability.yml|' \
    -e 's/127\.0\.0\.1:9100/node-exporter:9100/' \
    -e 's/127\.0\.0\.1:9115/blackbox-exporter:9115/' \
    "$source_dir/prometheus/prometheus.yml" > "$temp_dir/prometheus.yml"

grafana_dir="$source_dir/grafana/provisioning"
sed 's/127\.0\.0\.1:9090/prometheus:9090/' "$grafana_dir/datasources/prometheus.yml" \
    > "$temp_dir/grafana-prometheus.yml"
sed 's/127\.0\.0\.1:3100/loki:3100/' "$grafana_dir/datasources/loki.yml" \
    > "$temp_dir/grafana-loki.yml"
sed 's|/var/lib/recipehub-dashboards|/etc/recipehub-monitoring/grafana/dashboards|' \
    "$grafana_dir/dashboards/recipehub.yml" > "$temp_dir/grafana-dashboards.yml"
sed 's/recipehub-vm/recipehub-k8s/' "$grafana_dir/alerting/health.yml" \
    > "$temp_dir/grafana-health.yml"

sed -e 's/recipehub-vm/recipehub-k8s/' \
    -e 's/мониторинг ВМ/мониторинг Kubernetes/' \
    -e 's/,fstype=\\"ext4\\"//g' \
    -e 's/device=\\"enp0s3\\"/device=~\\"eth.*|enp.*|ens.*\\"/g' \
    -e 's/job=\\"docker\\"/job=\\"kubernetes\\"/g' \
    -e 's/container=~/service=~/' \
    -e 's/\${container:regex}/\${service:regex}/' \
    -e 's/"name": "container"/"name": "service"/' \
    -e 's/"label": "Контейнер"/"label": "Сервис"/' \
    -e 's/}, container)/}, service)/' \
    "$source_dir/grafana/dashboards/recipehub.json" > "$temp_dir/recipehub.json"

helm upgrade --install recipehub-monitoring "$lab_dir/monitoring" \
    --kube-context "$context" --namespace "$namespace" --wait --timeout 7m \
    --set-file "prometheusConfig=$temp_dir/prometheus.yml" \
    --set-file "availabilityRules=$source_dir/prometheus/availability.yml" \
    --set-file "blackboxConfig=$source_dir/blackbox.yml" \
    --set-file "lokiConfig=$source_dir/loki.yml" \
    --set-file "grafanaPrometheusSource=$temp_dir/grafana-prometheus.yml" \
    --set-file "grafanaLokiSource=$temp_dir/grafana-loki.yml" \
    --set-file "grafanaDashboardProvider=$temp_dir/grafana-dashboards.yml" \
    --set-file "grafanaAlert=$temp_dir/grafana-health.yml" \
    --set-file "grafanaDashboard=$temp_dir/recipehub.json"
