#!/bin/bash
set -euo pipefail
k(){ sudo -n kubectl -n carpetshop "$@"; }
catalog(){ curl -sS -m3 -o /dev/null -w '%{http_code}' http://127.0.0.1/api/v1/carpets || true; }
date -u
r=catalog-service
k rollout status deployment/$r --timeout=45s
test "$(k get deploy $r -o jsonpath='{.spec.replicas}')" = 1
old=$(k get pods -l app=$r -o jsonpath='{.items[0].metadata.name}')
uid=$(k get pod "$old" -o jsonpath='{.metadata.uid}')
echo "Before $old UID=$uid HTTP=$(catalog)"
test "$(catalog)" = 200
start=$SECONDS
test "$(k get pods -l app=$r -o name | wc -l)" = 1 || exit 1
k delete pod "$old" --wait=false
while ((SECONDS-start<120));do
 state=$(k get pods -l app=$r --no-headers -o 'custom-columns=NAME:.metadata.name,UID:.metadata.uid,READY:.status.containerStatuses[0].ready' | awk -v u="$uid" '$2!=u')
 code=$(catalog)
 echo "+$((SECONDS-start))s HTTP=$code $state"
 if [[ $code == 200 && $state == *true ]];then
 echo "Recovered in $((SECONDS-start))s"
 k get rs -l app=$r
 k get events --field-selector reason=SuccessfulCreate |grep catalog-service |tail -2 || true
 echo CATALOG_SELF_HEAL_OK
 exit 0
 fi
 sleep 1
done
exit 1
