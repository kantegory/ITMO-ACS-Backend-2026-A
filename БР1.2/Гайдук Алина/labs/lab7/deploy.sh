#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
    printf 'Usage: %s <kubectl-context> <image-tag>\n' "$0" >&2
    exit 2
fi

context=$1
image_tag=$2
namespace=recipehub-lab7
lab_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
kubectl_cmd=(kubectl --context "$context" --namespace "$namespace")

if [[ -z "$("${kubectl_cmd[@]}" get namespace "$namespace" --ignore-not-found -o name)" ]]; then
    "${kubectl_cmd[@]}" create namespace "$namespace"
fi

if [[ -z "$("${kubectl_cmd[@]}" get secret recipehub-runtime --ignore-not-found -o name)" ]]; then
    secret_file=$(mktemp)
    trap 'rm -f -- "$secret_file"' EXIT

    {
        printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)"
        printf 'JWT_ACCESS_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'JWT_REFRESH_SECRET=%s\n' "$(openssl rand -hex 32)"
        printf 'SERVICE_TOKEN=%s\n' "$(openssl rand -hex 32)"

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

    "${kubectl_cmd[@]}" create secret generic recipehub-runtime --from-env-file="$secret_file"
fi

helm upgrade --install recipehub "$lab_dir/chart" --kube-context "$context" \
    --namespace "$namespace" --set-string "imageTag=$image_tag" --wait --timeout 7m
