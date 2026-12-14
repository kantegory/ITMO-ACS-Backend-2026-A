#!/usr/bin/env bash
# ДЗ8: Argo CD в kind-кластер ЛР7 и приложение rental.
#   ./argocd/install.sh                                 # следить за веткой deploy, overlay gitops
#   REVISION=<ветка> OVERLAY=local ./argocd/install.sh  # любая ветка; local — образы из kind load
set -euo pipefail
cd "$(dirname "$0")"
ARGOCD_CHART_VERSION=10.20.9
REVISION=${REVISION:-deploy}
OVERLAY=${OVERLAY:-gitops}

helm repo add argo https://argoproj.github.io/argo-helm >/dev/null
helm repo update argo >/dev/null
helm upgrade --install argocd argo/argo-cd --version "$ARGOCD_CHART_VERSION" \
  -n argocd --create-namespace -f values.yaml --wait --timeout 10m

REVISION="$REVISION" OVERLAY="$OVERLAY" yq '
  .spec.source.targetRevision = strenv(REVISION) |
  .spec.source.path |= sub("overlays/[a-z]+$", "overlays/" + strenv(OVERLAY))' application.yaml \
  | kubectl apply -f -

echo "Argo CD: https://argocd.localtest.me  (admin / пароль:"
echo "  kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d)"
