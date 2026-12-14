#!/usr/bin/env bash
# Executed on the VK VM inside a unique upload directory under flock.
set -euo pipefail
rev="${1:?}"
[[ "$rev" =~ ^[0-9a-f]{40}$ ]]
node=k3d-recipes-vk-server-0
k() { sudo -n docker exec "$node" kubectl -n recipes "$@"; }
gzip -dc images.gz | sudo -n docker exec -i "$node" ctr -n k8s.io images import --platform linux/amd64 -
rm images.gz
apps=(auth-service recipe-service interaction-service api-gateway)
changed=()
rollback() {
  result=$?
  trap - EXIT
  if (( result != 0 )); then
    for app in "${changed[@]}"; do
      echo "Восстанавливаю $app"
      k rollout undo "deploy/$app" --to-revision="$(cat "$app.previous")" && k rollout status "deploy/$app" --timeout=180s || echo "Требуется проверка $app" >&2
    done
  fi
  exit "$result"
}
trap rollback EXIT
for app in "${apps[@]}"; do
  image="itmo/$app:$rev"
  k get deploy "$app" -o 'jsonpath={.metadata.annotations.deployment\.kubernetes\.io/revision}' > "$app.previous"
  patch="$(python3 - "$app" "$image" "$rev" <<'PY'
import json,sys
app,image,revision=sys.argv[1:]
container={"name":app,"image":image}
if app=="api-gateway":
    container["env"]=[{"name":"DEPLOY_REVISION","value":revision}]
print(json.dumps({"spec":{"template":{"spec":{"containers":[container]}}}}))
PY
)"
  k patch deployment "$app" -p "$patch"
  changed+=("$app")
  k rollout status "deploy/$app" --timeout=180s
done
curl --cacert public-cert.pem --noproxy '*' --retry 5 --retry-all-errors --retry-delay 2 -fsS https://90.156.214.237/health | python3 -c 'import sys,json; assert json.load(sys.stdin)["revision"]==sys.argv[1]' "$rev"
CURL_CA_BUNDLE="$PWD/public-cert.pem" python3 check_public.py https://90.156.214.237
echo "Cloud rollout passed: $rev"
