#!/usr/bin/env bash
set -euo pipefail
sha=${1:?Commit SHA required}
[[ $sha =~ ^[0-9a-f]{40}$ ]]
cd "$(dirname "$0")"
source "$HOME/backend-kubernetes/kubectl.sh"
services=(auth profile resume vacancy application reference)
images=()
for svc in "${services[@]}"; do
  image="backend-lab7-${svc}:$sha"
  sudo -n docker build -f "$svc-service/Dockerfile" -t "$image" .
  images+=("$image")
done
sudo -n docker image save --platform linux/amd64 "${images[@]}" |
  sudo -n docker exec -i k3d-lab7-server-0 ctr -n k8s.io images import --platform linux/amd64 -
k -n backend-lab7 get deployment auth-service >/dev/null
changed=()
rollback() {
  for svc in "${changed[@]}"; do
    k -n backend-lab7 rollout undo "deployment/$svc-service" || true
  done
}
trap rollback ERR
for i in "${!services[@]}"; do
  svc=${services[i]}
  current=$(k -n backend-lab7 get deployment "$svc-service" -o jsonpath='{.spec.template.spec.containers[0].image}')
  if [[ $current != "${images[i]}" ]]; then
    k -n backend-lab7 set image "deployment/$svc-service" "$svc-service=${images[i]}"
    changed+=("$svc")
  fi
  k -n backend-lab7 rollout status "deployment/$svc-service" --timeout=150s
done
bash "$HOME/backend-kubernetes/verify.sh"
echo "Verified release $sha"
