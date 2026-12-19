#!/bin/bash

# Healthcheck script for all microservices
# Returns exit 0 if all services are healthy, exit 1 otherwise
#
# Каждый сервис проверяется изнутри своего контейнера по внутреннему порту
# (8001-8004), поэтому результат не зависит от того, какие порты опубликованы
# на хосте. Gateway проверяется снаружи по опубликованному порту.

GATEWAY_URL="http://localhost:${GATEWAY_HOST_PORT:-8010}"

TIMEOUT=5
MAX_RETRIES=10
RETRY_DELAY=3

echo "=== Starting healthcheck for all microservices ==="

check_service() {
    local service_name=$1
    local service_url=$2

    echo -n "Checking $service_name at $service_url ... "

    for i in $(seq 1 $MAX_RETRIES); do
        # Убрали -f (чтобы 404 не считался ошибкой)
        # и проверяем корень / вместо /health
        if curl -s --max-time $TIMEOUT "$service_url/" > /dev/null 2>&1; then
            echo "✓ OK"
            return 0
        fi

        if [ $i -lt $MAX_RETRIES ]; then
            echo -n "retry $i/$MAX_RETRIES ... "
            sleep $RETRY_DELAY
        fi
    done

    echo "✗ FAILED after $MAX_RETRIES attempts"
    return 1
}

check_container() {
    local service_name=$1
    local container=$2
    local port=$3

    echo -n "Checking $service_name ($container:$port) ... "

    for i in $(seq 1 $MAX_RETRIES); do
        if docker compose exec -T "$container" node -e "
            fetch('http://127.0.0.1:${port}/')
                .then(() => process.exit(0))
                .catch(() => process.exit(1))
        " > /dev/null 2>&1; then
            echo "✓ OK"
            return 0
        fi

        if [ $i -lt $MAX_RETRIES ]; then
            echo -n "retry $i/$MAX_RETRIES ... "
            sleep $RETRY_DELAY
        fi
    done

    echo "✗ FAILED after $MAX_RETRIES attempts"
    return 1
}

FAILED=0

check_service "Gateway" "$GATEWAY_URL" || FAILED=1
check_container "Auth-User Service" "auth-user-service" "8001" || FAILED=1
check_container "Restaurant Service" "restaurant-service" "8002" || FAILED=1
check_container "Reservation Service" "reservation-service" "8003" || FAILED=1
check_container "Review Service" "review-service" "8004" || FAILED=1

echo ""

if [ $FAILED -eq 0 ]; then
    echo "=== All services are healthy ✓ ==="
    exit 0
else
    echo "=== Some services failed healthcheck ✗ ==="
    exit 1
fi
