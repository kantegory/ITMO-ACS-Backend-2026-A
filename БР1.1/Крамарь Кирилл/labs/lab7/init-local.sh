#!/usr/bin/env bash
# Creates credentials once per local cluster. Existing PVCs rely on them.
set -euo pipefail
umask 077
if [[ "$(kubectl config current-context)" != k3d-itmo-lr7 ]]; then
  echo 'Выберите локальный контекст k3d-itmo-lr7.' >&2
  exit 1
fi
kubectl create namespace recipes --dry-run=client -o yaml | kubectl apply -f -
mkdir -p .local
if [[ -z "$(kubectl -n recipes get secret app-credentials --ignore-not-found -o name)" ]]; then
  if [[ -n "$(kubectl -n recipes get pvc -o name)" ]]; then
    echo 'У стенда уже есть тома. Восстановите существующие пароли.' >&2
    exit 1
  fi
  (
    for name in AUTH_DB_PASSWORD RECIPE_DB_PASSWORD INTERACTION_DB_PASSWORD JWT_SECRET_KEY SERVICE_JWT_SECRET; do
      printf '%s=%s\n' "$name" "$(openssl rand -hex 32)"
    done
    rabbit_pass="$(openssl rand -hex 32)"
    printf 'RABBIT_PASSWORD=%s\nRABBITMQ_URL=amqp://recipes:%s@rabbitmq:5672\n' "$rabbit_pass" "$rabbit_pass"
  ) | kubectl -n recipes create secret generic app-credentials --from-env-file=/dev/stdin
fi
if [[ -n "$(kubectl -n recipes get secret recipes-tls --ignore-not-found -o name)" ]]; then
  kubectl -n recipes get secret recipes-tls -o 'jsonpath={.data.tls\.crt}' | openssl base64 -d -A > .local/tls.crt
  exit 0
fi
if [[ ! -s .local/tls.key || ! -s .local/tls.crt ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj '/CN=localhost' \
    -addext 'subjectAltName=DNS:localhost' -keyout .local/tls.key -out .local/tls.crt 2>/dev/null
fi
kubectl -n recipes create secret tls recipes-tls --cert=.local/tls.crt --key=.local/tls.key --dry-run=client -o yaml | kubectl apply -f -
