#!/usr/bin/env bash
# Apply tuned application resources and HPAs from Lab 8.
# Usage:
#   ./scripts/apply-lab8.sh
#   KUBECTL="sudo k3s kubectl" ./scripts/apply-lab8.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LAB_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -n "${KUBECTL:-}" ]]; then
  read -r -a KUBECTL_CMD <<< "$KUBECTL"
else
  KUBECTL_CMD=(kubectl)
fi

k() {
  "${KUBECTL_CMD[@]}" "$@"
}

echo "Checking cluster access and metrics-server..."
k get nodes
k -n kube-system get deployment metrics-server
k get --raw /apis/metrics.k8s.io/v1beta1/namespaces/fitness/pods >/dev/null

echo "Applying tuned application manifests..."
k apply -f "$LAB_DIR/k8s/10-applications-tuned.yaml"

echo "Applying Horizontal Pod Autoscalers..."
k apply -f "$LAB_DIR/k8s/11-hpa.yaml"

for service in auth user workout userworkouts progress blog; do
  k -n fitness rollout status "deployment/$service" --timeout=180s
done

echo "Current state:"
k -n fitness get deployments,pods,hpa
echo "CPU/memory metrics (first sample may be delayed by metrics-server):"
k -n fitness top pods || true
