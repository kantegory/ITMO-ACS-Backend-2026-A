#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ! -d "$1/app/user_service/src" ]]; then
    echo "Usage: $0 DEPLOYMENT_DIRECTORY" >&2
    exit 2
fi

cd "$1"
umask 077

rabbit_env=.rabbitmq.env
if [[ ! -f $rabbit_env ]]; then
    printf 'RABBITMQ_DEFAULT_USER=rental\nRABBITMQ_DEFAULT_PASS=%s\n' \
        "$(openssl rand -hex 24)" > "$rabbit_env"
fi
rabbit_password=$(sed -n 's/^RABBITMQ_DEFAULT_PASS=//p' "$rabbit_env")
if [[ -f app/user_service/.env ]]; then
    jwt_secret=$(sed -n 's/^JWT_SECRET_KEY=//p' app/user_service/.env)
    [[ -n $jwt_secret ]]
else
    jwt_secret=$(openssl rand -hex 32)
fi

prepare_service() {
    local service=app/$1 role=$2 port=$3
    if [[ ! -f "$service/.env" ]]; then
        cat > "$service/.env" <<ENV
NODE_ENV=production
APP_PORT=$port
DATABASE_HOST=postgres
DATABASE_PORT=5432
POSTGRES_DB=rental
POSTGRES_USER=rental_$role
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET_KEY=$jwt_secret
RABBITMQ_URL=amqp://rental:$rabbit_password@rabbitmq:5672
ENV
    fi

}

prepare_service user_service auth 8000
prepare_service property_service property 8001
prepare_service booking_service booking 8002
prepare_service engagement_service engagement 8003

if [[ ! -f .postgres.env ]]; then
    tmp=$(mktemp .postgres.env.XXXXXX)
    trap 'rm -f "$tmp"' EXIT
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)" > "$tmp"
    for role in auth property booking engagement; do
        directory=app/${role/auth/user}_service
        password=$(sed -n 's/^POSTGRES_PASSWORD=//p' "$directory/.env")
        [[ $password =~ ^[a-f0-9]+$ ]]
        printf '%s_PASSWORD=%s\n' "$(echo "$role" | tr '[:lower:]' '[:upper:]')" "$password" >> "$tmp"
    done
    mv "$tmp" .postgres.env
fi
