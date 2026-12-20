#!/usr/bin/env bash
# Запускается администратором после terraform apply, отдельно от CI.
set -euo pipefail
cd "$(dirname "$0")"
: "${TF_VAR_passwords:?Нужны те же пароли, что и при terraform apply}"
: "${JWT_SECRET:?Задайте общий секрет подписи JWT}"

db_host=$(terraform -chdir=infra/cluster output -raw db_host)
brokers=$(terraform -chdir=infra/cluster output -raw brokers)
[[ -n "$db_host" && -n "$brokers" ]] || exit 1
ca=$(mktemp -d)
trap 'rm -f "$ca/RootCA.pem" "$ca/CA.pem"; rmdir "$ca"' EXIT
for cert in RootCA.pem CA.pem; do
  curl -fsSL "https://storage.yandexcloud.net/cloud-certs/$cert" -o "$ca/$cert"
  openssl x509 -in "$ca/$cert" -noout -checkend 21600
done

kubectl create namespace booking --dry-run=client -o yaml | kubectl apply -f -
kubectl -n booking create configmap yc-ca --from-file="$ca" --dry-run=client -o yaml |
  kubectl apply -f -
kubectl -n booking create configmap booking-cloud --from-literal="DB_HOST=$db_host" \
  --from-literal="KAFKA_BROKERS=$brokers" --dry-run=client -o yaml | kubectl apply -f -

secret() {
  kubectl -n booking create secret generic "$1" --from-env-file=/dev/stdin --dry-run=client -o yaml |
    kubectl -n booking apply --server-side -f -
}

password() {
  jq -er --arg key "$1" '.[$key] | select(test("^[A-Za-z0-9_-]{24,63}$"))' <<< "$TF_VAR_passwords"
}

for db in auth restaurant booking; do
  pass=$(password "$db")
  printf 'DB_NAME=%s_db\nDB_USER=%s\nDB_PASSWORD=%s\n' "$db" "$db" "$pass" | secret "db-$db"
done
for user in producer consumer; do
  pass=$(password "$user")
  printf 'KAFKA_USERNAME=%s\nKAFKA_PASSWORD=%s\n' "$user" "$pass" | secret "kafka-$user"
done
printf 'JWT_SECRET=%s\n' "$JWT_SECRET" | secret jwt
if [[ -n ${SENTRY_DSN:-} ]]; then
  printf 'SENTRY_DSN=%s\n' "$SENTRY_DSN" | secret sentry
fi
