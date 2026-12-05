#!/usr/bin/env bash
set -euo pipefail
namespace=${NAMESPACE:-restaurant}
out=${1:-results/$(date -u +%Y%m%dT%H%M%SZ)}
mkdir -p "$out"
kubectl config current-context > "$out/context.txt"
kubectl -n "$namespace" get deployments,hpa,pods,pvc -o wide > "$out/resources.txt"
kubectl -n "$namespace" top pods --containers > "$out/top-pods.txt"
kubectl top nodes > "$out/top-nodes.txt"
kubectl -n "$namespace" get events --sort-by=.metadata.creationTimestamp > "$out/events.txt"
kubectl -n "$namespace" get hpa -o yaml > "$out/hpa.yaml"
kubectl -n "$namespace" get deployments -o yaml > "$out/deployments.yaml"
echo "Captured evidence in $out. Run before, during, and after the load test."
