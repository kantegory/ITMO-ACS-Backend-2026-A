#!/bin/sh
set -eu
umask 077
set -C
{
    for name in AUTH_DB_PASSWORD RECIPE_DB_PASSWORD INTERACTION_DB_PASSWORD JWT_SECRET_KEY SERVICE_JWT_SECRET RABBIT_PASSWORD; do
        value=$(openssl rand -hex 32)
        printf '%s=%s\n' "$name" "$value"
    done
} > .env
