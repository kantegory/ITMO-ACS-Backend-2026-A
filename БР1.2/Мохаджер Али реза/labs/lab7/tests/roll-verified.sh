#!/bin/bash
set -euo pipefail
cd ~/lr7
grep -q SELF_HEAL_OK self-heal.log
k(){ sudo -n kubectl -n carpetshop "$@"; }
d=deployment/catalog-service
rev(){ k get "$d" -o 'jsonpath={.metadata.annotations.deployment\.kubernetes\.io/revision}'; }
hash(){ k get "$d" -o jsonpath='{.spec.template}'|sha256sum|cut -d' ' -f1; }
probe(){
 python3 - "$1" <<'PY'
import urllib.request,json,sys
with urllib.request.urlopen("http://127.0.0.1/api/v1/carpets?test=lr7-roll",timeout=6) as r:
 v=r.headers.get("X-LR7-Version","absent")
 print("GET /api/v1/carpets HTTP",r.status,"X-LR7-Version:",v)
 assert r.status==200 and v==sys.argv[1] and isinstance(json.load(r)["items"],list)
PY
}
show(){ echo "Revision $(rev)"; k get pods -l app=catalog-service; }
date -u
k rollout status "$d" --timeout=45s
base=$(rev)
orig=$(hash)
show
probe absent
patch=$(python3 - <<'PY'
import json
js='const app=require("express").application,init=app.init;app.init=function(){init.call(this);this.use((req,res,next)=>{res.setHeader("X-LR7-Version","canary");next()})};require("./services/catalog-service/src/app.ts")'
print(json.dumps({"spec":{"template":{"spec":{"containers":[{"name":"catalog-service","command":["node","--require","tsx/cjs","-e",js]}]}}}}))
PY
)
undo(){
 if [[ $(rev) != "$base" ]];then
 k rollout undo "$d" --to-revision="$base"
 k rollout status "$d" --timeout=150s
 fi
}
trap undo EXIT
echo ROLLOUT
k patch "$d" --type=strategic -p "$patch"
k rollout status "$d" --timeout=120s
show
sleep 5
for i in {1..15};do
 if probe canary 2>/dev/null;then break;fi
 sleep 2
done
probe canary
echo ROLLBACK
t=$SECONDS
undo
trap - EXIT
sleep 6
show
probe absent
test "$(hash)" = "$orig"
echo "Original template restored in $((SECONDS-t))s"
k rollout history "$d"
k get pods
echo ROLLBACK_OK
