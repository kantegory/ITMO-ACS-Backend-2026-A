#!/usr/bin/env bash
set -euo pipefail

revision=${1:?Usage: deploy.sh GIT_SHA PUBLIC_HOST}
public_host=${2:?Usage: deploy.sh GIT_SHA PUBLIC_HOST}
release=$PWD
deployment="$HOME/rental-hw6"
legacy="$HOME/rental-lab4"
project=rental-lab4
services=(auth-service property-service booking-service engagement-service)

[[ $revision =~ ^[0-9a-f]{40}$ && $release == "$deployment"/release.* ]]

previous=$legacy
started_update=false
compose() {
    local directory=$1
    shift
    local files=(-f "$directory/docker-compose.yml")
    if [[ -f $directory/hw6.override.yml ]]; then
        files+=(-f "$directory/hw6.override.yml")
    fi
    sudo -n env COMPOSE_PARALLEL_LIMIT=2 docker compose -p "$project" "${files[@]}" "$@"
}

finish() {
    local status=$?
    if (( status == 0 )); then
        return
    fi
    if "$started_update"; then
        printf 'Deployment failed. Restoring %s\n' "$previous" >&2
        if ! compose "$previous" up --no-build --no-deps --wait --wait-timeout 120 "${services[@]}"; then
            printf 'Rollback failed. Release kept at %s\n' "$release" >&2
            exit "$status"
        fi
    fi
    rm -rf -- "$release"
    exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

exec 9>"$deployment/deploy.lock"
flock -w 120 9
if [[ -L $deployment/current ]]; then
    previous=$(readlink "$deployment/current")
fi

cp "$legacy/.rabbitmq.env" .rabbitmq.env
for directory in user_service property_service booking_service engagement_service; do
    cp "$legacy/$directory/.env" "$directory/.env"
done
bash prepare-environment.sh "$release"

tag="$revision-${release##*.}"
{
    printf 'services:\n'
    for service in "${services[@]}"; do
        printf '  %s:\n    image: %s-%s:%s\n' "$service" "$project" "$service" "$tag"
        if [[ $service == property-service ]]; then
            printf '    volumes:\n      - ../uploads:/app/uploads\n'
        fi
    done
} > hw6.override.yml

printf 'Building revision %s\n' "$revision"
compose "$release" config --quiet
compose "$release" build "${services[@]}"

if [[ ! -d $deployment/uploads ]]; then
    mkdir "$release/uploads"
    sudo -n docker cp rental-property-service:/app/uploads/. "$release/uploads/"
    mv "$release/uploads" "$deployment/uploads"
fi

started_update=true
compose "$release" up --no-build --no-deps --wait --wait-timeout 120 "${services[@]}"
bash check-api.sh http://127.0.0.1 "$public_host"
compose "$release" ps --format 'table {{.Service}}\t{{.Status}}'

ln -s "$release" "$release/current"
mv -Tf "$release/current" "$deployment/current"
printf 'Deployed revision %s\n' "$revision"
