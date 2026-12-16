#!/usr/bin/env bash
set -euo pipefail
umask 077

revision=${1:?Pass the Git commit SHA}
if [[ ! "$revision" =~ ^[0-9a-f]{40}$ ]]; then
    printf 'Invalid Git commit SHA: %s\n' "$revision" >&2
    exit 2
fi

app_root=/opt/recipehub
releases="$app_root/releases"
release="$releases/$revision"
env_file="$app_root/lab4/.env"
init_sql="$app_root/lab3/docker/postgres/init-multiple-databases.sql"

if [[ ! -r "$env_file" || ! -f "$init_sql" ]]; then
    printf 'Missing RecipeHub environment file or PostgreSQL initialization SQL under %s\n' "$app_root" >&2
    exit 1
fi

exec 9>"$releases/.deploy.lock"
flock -w 60 9

if [[ ! -d "$release" ]]; then
    unpack=$(mktemp -d "$releases/.unpack.XXXXXXXX")
    trap 'rm -rf -- "$unpack"' EXIT
    tar -xzf "$release.tar.gz" -C "$unpack"
    mv -T -- "$unpack" "$release"
    trap - EXIT
fi

export RECIPEHUB_IMAGE_TAG="$revision"
export RECIPEHUB_IMAGE_VERSION="$revision"
# Keep the PostgreSQL bind mount stable across release directories.
export RECIPEHUB_POSTGRES_INIT_SQL="$init_sql"

compose=(docker compose --project-name recipehub-lab4 --env-file "$env_file"
    -f "$release/lab3/docker-compose.yml" -f "$release/lab4/compose.server.yaml")

"${compose[@]}" config --quiet
for service in gateway identity-service catalog-service recipe-service blog-service engagement-service; do
    printf 'Building %s for %s\n' "$service" "$revision"
    "${compose[@]}" build "$service"
done

"${compose[@]}" up -d --no-build --wait --wait-timeout 240
"${compose[@]}" ps
curl -fsS --noproxy '*' --max-time 10 http://127.0.0.1:8080/healthz >/dev/null
printf 'RecipeHub is healthy on commit %s\n' "$revision"
