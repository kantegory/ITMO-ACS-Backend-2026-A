#!/bin/sh
set -eu
cd /opt/carpetshop || exit 1
docker compose exec -T api-gateway sh -ec '
for s in identity-service:3001 catalog-service:3002 cart-service:3003 order-service:3004 review-service:3005; do
  echo "=== $s ==="
  wget -T 5 -qO- "http://$s/health"
  echo
  metrics=$(wget -T 5 -qO- "http://$s/metrics")
  echo "$metrics" | grep "^app_http_requests_total{" | grep /health
  echo "$metrics" | grep "^app_http_request_duration_seconds_count{" | grep /health
done'
