#!/usr/bin/env bash
set -euo pipefail

root=${DEPLOY_PATH:-/opt/restaurant-booking}
repo="$root/repo"
student='БР1.1/Бородин Максим'
cd "$root"
exec 9>deploy.lock
flock -n 9 || { echo 'Деплой уже выполняется'; exit 1; }

git -C "$repo" fetch origin main
sha=${1:-$(git -C "$repo" rev-parse origin/main)}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] && git -C "$repo" merge-base --is-ancestor "$sha" origin/main || exit 1

mkdir -p releases
if [[ ! -d "releases/$sha" ]]; then
    tmp=$(mktemp -d "$root/releases/.deploy-XXXXXXXX")
    git -C "$repo" archive "$sha" "$student" | tar -x -C "$tmp"
    mv "$tmp" "releases/$sha"
fi

start() {
    local rev=$1
    local labs="$root/releases/$rev/$student/labs"
    local files=(-f "$labs/lab2/docker-compose.yaml" -f "$labs/lab4/docker-compose.yaml")
    if [[ -f "$root/monitoring" ]]; then
        files+=(-f "$labs/lab6/docker-compose.yaml")
    fi
    SENTRY_RELEASE="$rev" docker compose --env-file "$root/.env" -p booking "${files[@]}" up --build -d || return 1
    for i in {1..30}; do
        if curl -fsS --max-time 3 http://127.0.0.1:8080/health >/dev/null &&
           curl -fsS --max-time 3 http://127.0.0.1:8080/restaurants >/dev/null; then
            return 0
        fi
        sleep 2
    done
    return 1
}

previous=$(cat current.sha 2>/dev/null || true)
if ! start "$sha"; then
    echo "Ошибка запуска $sha"
    if [[ -n "$previous" && "$previous" != "$sha" ]]; then
        echo "Возвращаю $previous"
        start "$previous"
    fi
    exit 1
fi

printf '%s\n' "$sha" > current.sha
echo "Деплой завершён: $sha"
