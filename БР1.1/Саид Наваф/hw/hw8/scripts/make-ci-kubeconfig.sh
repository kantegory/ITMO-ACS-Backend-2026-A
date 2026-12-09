#!/usr/bin/env bash
# Собирает kubeconfig для ServiceAccount ci-deployer и кладёт его ВНЕ репозитория.
# Запускается администратором кластера в WSL один раз (после применения ci-rbac.yaml).
# Токен на экран не выводится.
set -euo pipefail

NS=prod
SECRET=ci-deployer-token
OUT="${1:-/etc/hw8-ci/kubeconfig}"

TOKEN="$(kubectl -n "$NS" get secret "$SECRET" -o jsonpath='{.data.token}' | base64 -d)"
CA="$(kubectl -n "$NS" get secret "$SECRET" -o jsonpath='{.data.ca\.crt}')"
SERVER="$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')"

if [ -z "$TOKEN" ] || [ -z "$CA" ] || [ -z "$SERVER" ]; then
  echo "Не удалось получить токен, CA или адрес API-сервера" >&2
  exit 1
fi

umask 077
mkdir -p "$(dirname "$OUT")"
chmod 700 "$(dirname "$OUT")"
cat > "$OUT" <<KCFG
apiVersion: v1
kind: Config
clusters:
  - name: jobsearch
    cluster:
      server: ${SERVER}
      certificate-authority-data: ${CA}
users:
  - name: ci-deployer
    user:
      token: ${TOKEN}
contexts:
  - name: ci
    context:
      cluster: jobsearch
      user: ci-deployer
      namespace: ${NS}
current-context: ci
KCFG
chmod 600 "$OUT"

echo "kubeconfig записан: $OUT (API: $SERVER)"
echo "--- проверка прав ci-deployer ---"
export KUBECONFIG="$OUT"
kubectl -n "$NS" get deployment job-search-api
echo -n "может патчить deployments: "; kubectl auth can-i patch deployments -n "$NS" || true
echo -n "может читать secrets:      "; kubectl auth can-i get secrets -n "$NS" || true
echo -n "может удалять deployments: "; kubectl auth can-i delete deployments -n "$NS" || true
echo -n "доступ к namespace kube-system: "; kubectl auth can-i get pods -n kube-system || true
