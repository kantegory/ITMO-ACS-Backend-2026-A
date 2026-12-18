#!/usr/bin/env bash
set -euo pipefail

namespace=jobsearch
deployment=jobsearch-api
repository=ghcr.io/mramfix/jobsearch-api
command_line=${1:-}

k() { /usr/local/bin/k3s kubectl -n "$namespace" "$@"; }

wait_for_api() {
  k rollout status "deployment/$deployment" --timeout=90s || return
  local attempt
  for attempt in {1..10}; do
    if k --request-timeout=5s get --raw "/api/v1/namespaces/$namespace/services/http:$deployment:http/proxy/v1/skills" >/dev/null; then
      printf '%s\n' 'API smoke check: HTTP 200'
      return 0
    fi
    sleep 2
  done
  return 1
}

if [[ "$command_line" != rollback && ! "$command_line" =~ ^deploy\ [a-f0-9]{40}$ ]]; then
  printf '%s\n' 'Expected deploy <commit SHA> or rollback.' >&2
  exit 2
fi
exec 9>/run/lock/jobsearch-hw8.lock
flock -w 30 9

if [[ "$command_line" == rollback ]]; then
  k rollout undo "deployment/$deployment"
  wait_for_api
  exit
fi

sha=${command_line#deploy }
image="$repository:$sha"
previous=$(k get "deployment/$deployment" -o jsonpath='{.spec.template.spec.containers[?(@.name=="api")].image}')
gzip -dc | /usr/local/bin/k3s ctr images import -
/usr/local/bin/k3s ctr images list -q | grep -Fx "$image" >/dev/null

k set image "deployment/$deployment" "api=$image"
if ! wait_for_api; then
  printf 'Restoring %s after failed rollout.\n' "$previous" >&2
  k set image "deployment/$deployment" "api=$previous"
  wait_for_api
  exit 1
fi
