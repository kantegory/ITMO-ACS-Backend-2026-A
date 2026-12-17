#!/usr/bin/env bash
set -euo pipefail

base_url=${1:?Usage: check-api.sh BASE_URL}
curl_args=(--silent --show-error --max-time 5 --output /dev/null --write-out '%{http_code}')
if [[ -n ${2:-} ]]; then
    curl_args+=(--header "Host: $2")
fi

check() {
    local route=$1 expected=$2 actual=000
    for attempt in {1..15}; do
        if actual=$(curl "${curl_args[@]}" "${base_url%/}$route") && [[ $actual == "$expected" ]]; then
            printf '%s -> HTTP %s\n' "$route" "$actual"
            return
        fi
        if (( attempt < 15 )); then
            sleep 2
        fi
    done
    printf '%s -> HTTP %s (expected %s)\n' "$route" "$actual" "$expected" >&2
    return 1
}

check /docs/ 200
check /api/properties 200
check /api/users/me 401
check /api/bookings/my 401
check /api/conversations 401
check /api/internal/properties/1 404
