#!/bin/bash
set -euo pipefail

cd "$HOME/backend-lr4"
compose=(sudo -n docker compose -p job-search-lr4 -f compose.server.yaml)
services=(user-service reference-service vacancy-service response-service)

# Проверка команды подключения
read -r action sha <<< "${SSH_ORIGINAL_COMMAND:-}"
if [[ $action == check ]]; then exec "${compose[@]}" ps; fi
[[ $action == verify || $action == deploy ]] || exit 1
[[ $sha =~ ^[0-9a-f]{40}$ ]] || exit 1

# Получение и распаковка архива
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
gzip -dc > "$tmp/code.tar"
[[ $(git get-tar-commit-id < "$tmp/code.tar") == "$sha" ]] || exit 1
tar -xf "$tmp/code.tar" -C "$tmp" user_service reference_service vacancy_service response_service

# Проверка файлов микросервисов
for service in "${services[@]}"; do
    dir=${service/-/_}
    test -f "$tmp/$dir/package.json"
    test -f "$tmp/$dir/package-lock.json"
    test -f "$tmp/$dir/tsconfig.json"
    test -d "$tmp/$dir/src"
done

# Обновление исходного кода
"${compose[@]}" config -q
opts=(-rc --delete --exclude=.env)
if [[ $action == verify ]]; then opts+=(--dry-run --itemize-changes); fi

for service in "${services[@]}"; do
    dir=${service/-/_}
    rsync "${opts[@]}" "$tmp/$dir/" "$dir/"
done

if [[ $action == verify ]]; then echo "VERIFIED $sha"; exit 0; fi

# Сборка и запуск микросервисов
"${compose[@]}" --parallel 1 up -d --build --no-deps --wait --wait-timeout 180 "${services[@]}"
echo "DEPLOYED $sha"
