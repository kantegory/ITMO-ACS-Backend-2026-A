#!/usr/bin/env bash
set -euo pipefail

kubectl "$@" apply -f "$(dirname "$0")/manifests/namespace.yaml"
if [[ "$(kubectl "$@" -n jobsearch get secret jobsearch-secrets --ignore-not-found -o name)" != "" ]]; then
  printf '%s\n' 'Secret jobsearch-secrets already exists.'
  exit 0
fi

db_password=$(openssl rand -hex 24)
jwt_secret=$(openssl rand -hex 32)
{
  printf 'POSTGRES_PASSWORD=%s\n' "$db_password"
  printf 'JWT_SECRET=%s\n' "$jwt_secret"
  printf 'DATABASE_URL=postgres://jobsearch:%s@postgres:5432/jobsearch?sslmode=disable\n' "$db_password"
} | kubectl "$@" -n jobsearch create secret generic jobsearch-secrets --from-env-file=/dev/stdin
