#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -e .env.server ]]; then
  echo '.env.server already exists; keeping existing credentials.'
  exit 0
fi
umask 077
set -o noclobber
{
  for name in POSTGRES_PASSWORD APP_DB_PASSWORD RABBITMQ_PASSWORD SERVICE_TOKEN GATEWAY_TOKEN JWT_SECRET_KEY; do
    printf '%s=%s\n' "$name" "$(openssl rand -hex 32)"
  done
} > .env.server
echo 'Created .env.server with random credentials (permissions 600).'
