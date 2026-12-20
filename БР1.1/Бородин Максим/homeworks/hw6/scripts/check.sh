#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../../labs/lab2"

url=http://127.0.0.1:${TEST_PORT:-8080}
curl --retry 10 --retry-delay 3 --retry-all-errors -fsS "$url/health"
curl -fsS "$url/api-docs/openapi.yaml" | cmp - ../../homeworks/hw9/docs/openapi.yaml

email="newman-$(openssl rand -hex 6)@example.test"
password=$(openssl rand -hex 20)
curl -fsS -o /dev/null -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"password\":\"$password\"}" "$url/register"
docker compose exec -T postgres psql -U postgres -d auth_db -v ON_ERROR_STOP=1 \
    -c "UPDATE users SET role='admin' WHERE email='$email'"

newman run postman_collection.json --env-var "baseUrl=$url" \
    --env-var "adminEmail=$email" --env-var "adminPassword=$password"
cd ../../homeworks/hw9/docs/postman
newman run booking.postman_collection.json -e local.postman_environment.json \
    --env-var "baseUrl=$url" --env-var "adminEmail=$email" --env-var "adminPassword=$password"
