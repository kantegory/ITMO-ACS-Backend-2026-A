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
revision=
if IFS= read -r -t 10 -n 41 revision; then
  if [[ ! $revision =~ ^[a-f0-9]{40}$ ]]; then
    echo 'Invalid cloud configuration revision.' >&2
    exit 2
  fi
  if IFS= read -r -t 10 -n 1 extra || [[ $? != 1 || -n $extra ]]; then
    echo 'Unexpected data after the revision.' >&2
    exit 2
  fi
elif [[ $? != 1 || -n $revision ]]; then
  echo 'Expected six image references and an optional Git revision.' >&2
  exit 2
fi

# Prevent two deploys from modifying the same workloads at once.
exec 9>/run/lock/br-cloud-deploy.lock
flock -w 30 9
"${kube[@]}" get deployment "${services[@]}" >/dev/null

# The previous workflow sends only images. The new one also supplies the revision
# of the cloud config from the same commit, in this fixed public repository.
if [[ -n $revision ]]; then
  # GitHub can serve fork objects by SHA. Accept only history reachable from main.
  compare_url="https://api.github.com/repos/Namil27/ITMO-ACS-Backend-2026-A/compare/$revision...main?per_page=1"
  if ! curl --fail --silent --show-error --proto '=https' --connect-timeout 10 --max-time 30 "$compare_url" |
    python3 -c 'import json, sys
comparison = json.load(sys.stdin)
ancestor = comparison.get("merge_base_commit", {}).get("sha")
sys.exit(not (ancestor == sys.argv[1] and comparison.get("status") in ("identical", "ahead")))
' "$revision"; then
    echo 'The cloud configuration revision is not confirmed in main.' >&2
    exit 2
  fi
  config=$(mktemp -d)
  trap 'rm -rf -- "$config"' EXIT
  mkdir "$config/monitoring"
  source_url="https://raw.githubusercontent.com/Namil27/ITMO-ACS-Backend-2026-A/$revision/%D0%91%D0%A01.2/Miliutin_Nikita/cloud/k8s"
  for file in resources.tsv gateway-hpa.yaml monitoring/{kustomization.yaml,stack.yaml,prometheus.yml,datasource.yml,provider.yml,dashboard.json}; do
    curl --fail --silent --show-error --proto '=https' --connect-timeout 10 --max-time 30 \
      --max-filesize 1048576 --retry 2 "$source_url/$file" --output "$config/$file"
  done
  /opt/br-hw8/apply-cloud-config.sh "$config"
fi

for index in "${!services[@]}"; do
  service=${services[$index]}
  "${kube[@]}" set image "deployment/$service" "$service=${images[$index]}"
  "${kube[@]}" rollout status "deployment/$service" --timeout=150s
done
"${kube[@]}" get deployment "${services[@]}"
