#!/usr/bin/env bash
set -euo pipefail

# The installer from lab7 disabled this packaged K3s add-on in the systemd unit.
unit=$(systemctl show -p FragmentPath --value k3s)
if ! k3s kubectl -n kube-system get deployment metrics-server >/dev/null 2>&1; then
  if grep -Fq "'--disable=metrics-server'" "$unit"; then
    cp -a -- "$unit" "${unit}.before-lab8"
    sed -i "/^[[:space:]]*'--disable=metrics-server'[[:space:]]*\\\\$/d" "$unit"
    if grep -Fq "'--disable=metrics-server'" "$unit"; then
      echo "Check the K3s metrics-server flag in $unit" >&2
      exit 1
    fi
    systemctl daemon-reload
    systemctl restart k3s
  fi
fi
k3s kubectl -n kube-system wait --for=create deployment/metrics-server --timeout=90s
k3s kubectl -n kube-system rollout status deployment/metrics-server --timeout=120s
k3s kubectl wait --for=condition=Available apiservice/v1beta1.metrics.k8s.io --timeout=90s
