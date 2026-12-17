#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ! -d "$1/user_service/src" ]]; then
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
if [[ -f user_service/.env ]]; then
    jwt_secret=$(sed -n 's/^JWT_SECRET_KEY=//p' user_service/.env)
    [[ -n $jwt_secret ]]
else
    jwt_secret=$(openssl rand -hex 32)
fi

prepare_service() {
    local service=$1 db=$2 port=$3
    if [[ ! -f "$service/.env" ]]; then
        cat > "$service/.env" <<ENV
NODE_ENV=production
APP_PORT=$port
DATABASE_HOST=$db
DATABASE_PORT=5432
POSTGRES_DB=rental
POSTGRES_USER=rental
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET_KEY=$jwt_secret
RABBITMQ_URL=amqp://rental:$rabbit_password@rabbitmq:5672
ENV
    fi

    touch "$service/.dockerignore"
    for pattern in .env '.env.*' node_modules dist .git; do
        if ! grep -Fxq -- "$pattern" "$service/.dockerignore"; then
            printf '\n%s\n' "$pattern" >> "$service/.dockerignore"
        fi
    done
}

prepare_service user_service auth-db 8000
prepare_service property_service property-db 8001
prepare_service booking_service booking-db 8002
prepare_service engagement_service engagement-db 8003
