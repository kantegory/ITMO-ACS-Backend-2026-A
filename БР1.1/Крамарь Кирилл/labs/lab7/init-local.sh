#!/usr/bin/env bash
# Creates credentials once per lab cluster. Existing PVCs rely on them.
set -euo pipefail
umask 077
case "$(kubectl config current-context)" in
  k3d-itmo-lr7) cert_name=localhost; san=DNS:localhost; cert_dir=.local ;;
  k3d-recipes-vk) cert_name=90.156.214.237; san=IP:90.156.214.237; cert_dir=.local/cloud ;;
  *) echo 'Неизвестный контекст ЛР7' >&2; exit 1 ;;
esac
kubectl create namespace recipes --dry-run=client -o yaml | kubectl apply -f -
mkdir -p "$cert_dir"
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
  kubectl -n recipes get secret recipes-tls -o 'jsonpath={.data.tls\.crt}' | openssl base64 -d -A > "$cert_dir/tls.crt"
  exit 0
fi
if [[ ! -s "$cert_dir/tls.key" || ! -s "$cert_dir/tls.crt" ]]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj "/CN=$cert_name" \
    -addext "subjectAltName=$san" -keyout "$cert_dir/tls.key" -out "$cert_dir/tls.crt" 2>/dev/null
fi
kubectl -n recipes create secret tls recipes-tls --cert="$cert_dir/tls.crt" --key="$cert_dir/tls.key" --dry-run=client -o yaml | kubectl apply -f -
