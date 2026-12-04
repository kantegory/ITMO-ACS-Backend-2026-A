#!/usr/bin/env bash
set -euo pipefail
umask 077

k=(sudo k3s kubectl -n restaurant)
if "${k[@]}" get secret restaurant-config -o name 2>/dev/null | grep -q '^secret/'; then
  echo 'restaurant-config уже существует. Значения сохранены.'
  exit 0
fi
jwt=$(openssl rand -hex 32)
service_key=$(openssl rand -hex 32)
rabbit=$(openssl rand -hex 24)
pg_admin=$(openssl rand -hex 24)
pg_replica=$(openssl rand -hex 24)
pg_auth=$(openssl rand -hex 24)
pg_restaurant=$(openssl rand -hex 24)
pg_reservation=$(openssl rand -hex 24)

tmp=$(mktemp)
trap 'rm -f -- "$tmp"' EXIT
cat > "$tmp" <<EOF
JWT_SECRET=$jwt
SERVICE_KEY=$service_key
RABBITMQ_DEFAULT_USER=restaurant
RABBITMQ_DEFAULT_PASS=$rabbit
RABBITMQ_URL=amqp://restaurant:$rabbit@rabbitmq:5672
POSTGRES_PASSWORD=$pg_admin
REPLICATION_PASSWORD=$pg_replica
AUTH_DB_PASSWORD=$pg_auth
RESTAURANT_DB_PASSWORD=$pg_restaurant
RESERVATION_DB_PASSWORD=$pg_reservation
AUTH_DATABASE_URL=postgresql://auth_app:$pg_auth@postgres-rw:5432/auth
RESTAURANT_DATABASE_URL=postgresql://restaurant_app:$pg_restaurant@postgres-rw:5432/restaurant
RESERVATION_DATABASE_URL=postgresql://reservation_app:$pg_reservation@postgres-rw:5432/reservation
EOF
"${k[@]}" create secret generic restaurant-config --from-env-file="$tmp"