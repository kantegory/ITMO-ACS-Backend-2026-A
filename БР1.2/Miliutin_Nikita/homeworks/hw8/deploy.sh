#!/usr/bin/env bash
set -euo pipefail

services=(auth restaurants tables notifications reservations gateway)
registry_image=ghcr.io/namil27/itmo-acs-backend-2026-a-cloud
kube=(/usr/local/bin/k3s kubectl -n restaurant-booking)

if [[ ${SSH_ORIGINAL_COMMAND:-} != deploy ]]; then
  echo 'The SSH key only accepts the deploy command.' >&2
  exit 2
fi

# Validate the complete release before changing any Deployment.
images=()
for service in "${services[@]}"; do
  IFS= read -r -t 10 -n 180 image
  digest=${image#"$registry_image@"}
  if [[ $image != "$registry_image@"* || ! $digest =~ ^sha256:[a-f0-9]{64}$ ]]; then
    printf 'Invalid image for %s\n' "$service" >&2
    exit 2
  fi
  images+=("$image")
done
if IFS= read -r -t 10 -n 1 extra || [[ $? != 1 || -n $extra ]]; then
  echo 'Expected exactly six image references.' >&2
  exit 2
fi

# Prevent two deploys from modifying the same workloads at once.
exec 9>/run/lock/br-cloud-deploy.lock
flock -w 30 9
"${kube[@]}" get deployment "${services[@]}" >/dev/null

for index in "${!services[@]}"; do
  service=${services[$index]}
  "${kube[@]}" set image "deployment/$service" "$service=${images[$index]}"
  "${kube[@]}" rollout status "deployment/$service" --timeout=150s
done
"${kube[@]}" get deployment "${services[@]}"
