#!/bin/bash
set -euo pipefail
k(){ sudo -n kubectl -n carpetshop "$@"; }
review(){ curl -sS -m3 -o /dev/null -w '%{http_code}' http://127.0.0.1/api/v1/users/me/reviews || true; }
date -u
r=review-service
k rollout status deployment/$r --timeout=45s
test "$(k get deploy $r -o jsonpath='{.spec.replicas}')" = 1
old=$(k get pods -l app=$r -o jsonpath='{.items[0].metadata.name}')
uid=$(k get pod "$old" -o jsonpath='{.metadata.uid}')
echo "Before $old UID=$uid HTTP=$(review)"
test "$(review)" = 401
start=$SECONDS
k delete pod "$old" --wait=false
while ((SECONDS-start<120));do
 state=$(k get pods -l app=$r --no-headers -o 'custom-columns=NAME:.metadata.name,UID:.metadata.uid,READY:.status.containerStatuses[0].ready' | awk -v u="$uid" '$2!=u')
 code=$(review)
 echo "+$((SECONDS-start))s HTTP=$code $state"
 if [[ $code == 401 && $state == *true ]];then
 echo "Recovered in $((SECONDS-start))s"
 k get rs -l app=$r
 k get events --field-selector reason=SuccessfulCreate |grep review-service |tail -2 || true
 echo SELF_HEAL_OK
 exit 0
 fi
 sleep 1
done
exit 1
