#!/usr/bin/env bash
# Install the initial release from a tested six-image build; never upgrade it here.
set -euo pipefail

if [[ $# != 3 || ! $2 =~ ^[a-z0-9]{20}$ || ! $3 =~ ^[0-9a-f]{40}$ ]]; then
    echo "Usage: bash baseline.sh <lab7-chart> <yc-registry-id> <full-commit-sha>" >&2
    exit 2
fi
namespace=recipehub-hw8
registry=$2
revision=$3
kube=(sudo k3s kubectl --namespace "$namespace")
helm_cmd=(sudo env HELM_DRIVER=configmap KUBECONFIG=/etc/rancher/k3s/k3s.yaml helm --namespace "$namespace")
"${kube[@]}" get namespace "$namespace" -o name

# This file lives only in tmpfs and is removed before Helm runs.
secret=$("${kube[@]}" get secret recipehub-runtime --ignore-not-found -o name)
if [[ -z "$secret" ]]; then
    umask 077
    secret_file=$(mktemp /dev/shm/recipehub.XXXXXXXX)
    trap 'rm -f -- "$secret_file"' EXIT
    {
        printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        for key in JWT_ACCESS_SECRET JWT_REFRESH_SECRET SERVICE_TOKEN; do
            printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
        done
        rabbit_password=$(openssl rand -hex 24)
        printf 'RABBITMQ_PASSWORD=%s\n' "$rabbit_password"
        printf 'RABBITMQ_URL=amqp://recipehub:%s@rabbitmq:5672/\n' "$rabbit_password"
        for service in identity catalog recipe blog engagement; do
            database="recipehub_$service"
            password=$(openssl rand -hex 24)
            printf '%s_DB_PASSWORD=%s\n' "${service^^}" "$password"
            printf '%s_DATABASE_URL=postgres://%s:%s@postgres:5432/%s?sslmode=disable\n' \
                "${service^^}" "$database" "$password" "$database"
        done
    } > "$secret_file"
    "${kube[@]}" create secret generic recipehub-runtime --from-env-file="$secret_file"
    rm -f -- "$secret_file"
    trap - EXIT
fi

release=$("${helm_cmd[@]}" list --filter '^recipehub$' -q)
if [[ -z "$release" ]]; then
    "${helm_cmd[@]}" install recipehub "$1" --wait --timeout 9m \
        --set-string "imagePrefix=cr.yandex/$registry/recipehub-" --set-string "imageTag=$revision"
fi
"${helm_cmd[@]}" status recipehub
"${kube[@]}" get deployments,statefulsets,ingress,pvc
