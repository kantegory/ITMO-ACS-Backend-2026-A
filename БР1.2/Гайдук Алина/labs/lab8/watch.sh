#!/usr/bin/env bash
# На ВМ ЛР8. Каждая строка — изменение объекта или снимок границы наблюдения.
set -euo pipefail
seconds=${1:-780}
[[ $seconds =~ ^[1-9][0-9]*$ ]] || exit 2
[[ $(hostname) == recipehub-hw8 ]] || exit 1

observe() {
    local kind=$1 columns=$2 result
    local -a get=(sudo -n k3s kubectl -n recipehub-hw8 get "$kind" identity-service
                  --no-headers -o "custom-columns=$columns")
    {
        result=0
        timeout "${seconds}s" "${get[@]}" -w || result=$?
        if (( result != 124 )); then
            echo "Watch $kind ended early (status $result)" >&2
            return 1
        fi
        "${get[@]}"
    } | while read -r current desired metric; do
        metric=${metric//<none>/}
        ready='' cpu=''
        if [[ $kind == hpa ]]; then cpu=$metric; else ready=$metric; fi
        printf '%s,%s,%s,%s,%s,%s\n' "$(date -u +%FT%T.%3NZ)" "$kind" \
            "${current//<none>/}" "${desired//<none>/}" "$ready" "$cpu"
    done
}

echo 'utc,kind,current,desired,ready,cpu_pct'
observe hpa 'CURRENT:.status.currentReplicas,DESIRED:.status.desiredReplicas,CPU:.status.currentMetrics[0].resource.current.averageUtilization' &
watch_hpa=$!
observe deployment 'CURRENT:.status.replicas,DESIRED:.spec.replicas,READY:.status.readyReplicas' &
watch_deploy=$!
status=0
wait "$watch_hpa" || status=1
wait "$watch_deploy" || status=1
exit "$status"
