#!/usr/bin/env bash
set -Eeuo pipefail
exec 9>"$HOME/hw8/catalog.lock"
flock -n 9 || exit 2
target=$1
mode=$2
[[ $target =~ ^ghcr\.io/alirzw-mhjr/carpetshop-((identity|cart|order|review|catalog)-service|api-gateway)@sha256:[a-f0-9]{64}$ ]]
service=${BASH_REMATCH[1]}
d=deployment/$service
config=$3
k(){ sudo -n kubectl -n carpetshop "$@"; }
image(){ k get "$d" -o jsonpath='{.spec.template.spec.containers[0].image}'; }
revision(){ k get "$d" -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}'; }
url=http://127.0.0.1/api/v1/carpets
health(){
  curl --max-time 5 -fsS "$url" | python3 -c 'import json,sys; j=json.load(sys.stdin); assert isinstance(j["items"],list) and isinstance(j["total"],int);print("Catalog HTTP 200 total",j["total"])'
}
show(){
  echo "Revision $(revision) image $(image)"
  k get pods -l app="$service" -o wide
}
ready(){
  k rollout status "$d" --timeout=120s || return 1
  test "$(image)" = "$1" || return 1
  show
  health
}
k rollout status "$d" --timeout=45s
old=$(image)
rev=$(revision)
test "$(k get "$d" -o jsonpath='{.spec.strategy.type} {.spec.strategy.rollingUpdate.maxUnavailable} {.spec.strategy.rollingUpdate.maxSurge} {.spec.template.spec.containers[0].imagePullPolicy}')" = 'RollingUpdate 0 1 IfNotPresent'
test "$(k get "$d" -o jsonpath='{.spec.template.spec.containers[0].readinessProbe.httpGet.path}')" = /health
if [[ $service == api-gateway ]]; then
  test "$(k get cm gateway-config -o jsonpath='{.data.default\.conf}' | sha256sum | cut -d' ' -f1)" = "$config"
else
  k get cm schema-config -o jsonpath='{.data.create-data-source\.ts}' | grep -q 'synchronize: false'
fi
sudo -n k3s crictl inspecti "$old" >/dev/null
# Normalize short index aliases created by older containerd imports.
ctr(){ sudo -n k3s ctr -n k8s.io images "$@"; }
tag="${target%@*}:sha256-${target##*:}"
ctr ls | awk -v n="$tag" -v d="${target#*@}" '$1==n && $3==d{ok=1} END{exit !ok}'
if ! ctr ls -q | grep -Fx "$target"; then
  ctr tag "$tag" "$target"
fi
sleep 2
aliases=$(sudo -n k3s crictl inspecti "$target" | python3 -c 'import json,sys;print("\n".join(json.load(sys.stdin)["status"]["repoDigests"]))')
while read -r alias; do
  if [[ $alias =~ ^docker\.io/library/import-[0-9-]+@sha256:[0-9a-f]{64}$ ]]; then
    short=${alias#docker.io/library/}
    if ! ctr ls -q | grep -Fx "$alias"; then
      ctr ls | awk -v n="$short" -v d="${alias#*@}" '$1==n && $3==d{ok=1} END{exit !ok}'
      ctr tag "$short" "$alias"
    fi
  fi
done <<< "$aliases"
echo "Verify imported digest $target"
sudo -n k3s crictl inspecti "$target" | python3 -c 'import json,sys; assert sys.argv[1] in json.load(sys.stdin)["status"]["repoDigests"]' "$target"
echo "BEFORE RollingUpdate maxUnavailable=0 maxSurge=1"
show
health
if [[ $old == "$target" ]]; then echo ALREADY_DEPLOYED; exit 0; fi
test "$(k set image "$d" "$service"="$target" --dry-run=server -o jsonpath='{.spec.template.spec.containers[0].image}')" = "$target"
restore_selector(){
  if [[ ${switched:-0} == 1 ]]; then
    k patch svc api-gateway --type=merge -p '{"spec":{"selector":{"pod-template-hash":null}}}' || return 1
    switched=0
  fi
}
gateway_update(){
  test "$(k get svc api-gateway -o jsonpath='{.spec.selector}')" = '{"app":"api-gateway"}'
  test "$(k get "$d" -o jsonpath='{.spec.replicas}')" = 1
  # Hold both pods until Traefik has drained the old endpoint.
  hold=1
  k patch "$d" --type=strategic -p "$(printf '{"spec":{"minReadySeconds":180,"template":{"spec":{"containers":[{"name":"api-gateway","image":"%s","lifecycle":{"preStop":{"exec":{"command":["/bin/sh","-c","sleep 15"]}}}}]}}}}' "$target")"
  for i in {1..45}; do
    hash=$(k get pods -l app=api-gateway -o json | python3 -c 'import sys,json
for p in json.load(sys.stdin)["items"]:
 if p["spec"]["containers"][0]["image"] == sys.argv[1] and not p["metadata"].get("deletionTimestamp") and any(c["type"]=="Ready" and c["status"]=="True" for c in p["status"].get("conditions",[])):
  print(p["metadata"]["labels"]["pod-template-hash"])' "$target")
    [[ -n $hash ]] && break
    sleep 2
  done
  [[ $hash =~ ^[a-z0-9]+$ ]]
  show
  sleep 8
  health
  k wait --for=condition=Ready pod -l "app=api-gateway,pod-template-hash=$hash" --timeout=5s
  switched=1
  k patch svc api-gateway --type=merge -p "$(printf '{"spec":{"selector":{"pod-template-hash":"%s"}}}' "$hash")"
  sleep 15
  health
  ! grep -vx 200 http.log || return 1
  k patch "$d" --type=merge -p '{"spec":{"minReadySeconds":10}}'
  hold=0
  k rollout status "$d" --timeout=90s
  restore_selector
  sleep 8
}
rollback(){
  echo "ROLLBACK to revision $rev"
  k rollout undo "$d" --to-revision="$rev" || return 1
  ready "$old" || return 1
  echo ROLLBACK_OK
}
finish(){
  rc=$?
  trap - EXIT
  set +e
  restore_selector || echo SELECTOR_RESTORE_FAILED
  if [[ ${hold:-0} == 1 ]]; then k patch "$d" --type=merge -p '{"spec":{"minReadySeconds":10}}'; fi
  if ((rc!=0)) && [[ $(image) == "$target" ]]; then
    k get events --field-selector type=Warning | tail -5
    echo "Recovery after failed check"
    rollback || echo RECOVERY_FAILED
  fi
  touch stop
  wait "$monitor"
  sort http.log | uniq -c
  exit "$rc"
}
(
 while [[ ! -f stop ]]; do
   curl -s --max-time 4 -o /dev/null -w '%{http_code}\n' "$url" >> http.log || true
   sleep 0.5
 done
) &
monitor=$!
trap finish EXIT
update(){
  echo "ROLLOUT $(date -u +%T)"
  test "$(image)" = "$old"
  if [[ $service == api-gateway ]]; then gateway_update; else k set image "$d" "$service"="$target"; fi
  sleep 2
  show
  ready "$target"
  echo ROLLOUT_OK
}
update
if [[ $mode == drill ]]; then
  rollback
  rev=$(revision)
  echo "REDEPLOY"
  update
fi
k rollout history "$d"
test -s http.log
if grep -vx '200' http.log; then echo HTTP_FAILURE; exit 1; fi
echo "$service CD_OK"
