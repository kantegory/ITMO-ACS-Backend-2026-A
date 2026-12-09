#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."

env_file="${ENV_FILE:-.env}"
test -f "$env_file" || {
  echo "Missing deployment environment file." >&2
  exit 1
}

compose() {
  docker compose --project-name fitness-deployment --env-file "$env_file" -f docker-compose.prod.yml "$@"
}

compose config --quiet
docker network inspect fitness-network >/dev/null 2>&1 ||
  docker network create fitness-network
compose up -d --build --remove-orphans

public_port="${PUBLIC_PORT:-$(sed -n 's/^PUBLIC_PORT=//p' "$env_file")}"
public_port="${public_port:-80}"

check_health() {
  url="http://127.0.0.1:${public_port}/health"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 5 "$url" >/dev/null
  elif command -v wget >/dev/null 2>&1; then
    wget -q -T 5 -O- "$url" >/dev/null
  else
    compose exec -T nginx wget -q -T 5 -O- http://127.0.0.1/health >/dev/null
  fi
}

attempt=1
while [ "$attempt" -le 30 ]; do
  if check_health; then
    echo "Deployment is healthy."
    exit 0
  fi
  attempt=$((attempt + 1))
  sleep 2
done

compose ps
compose logs --tail=30
echo "Deployment health check failed." >&2
exit 1
