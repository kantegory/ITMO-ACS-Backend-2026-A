#!/usr/bin/env bash
set -euo pipefail
umask 077
cd ~/lr7
k(){ sudo kubectl -n carpetshop "$@"; }
b=backups/20261227T192516Z
(cd "$b";sha256sum -c SHA256SUMS)
for n in identity catalog cart order review;do
 pw=$(k get secret "$n-service-auth" -o jsonpath='{.data.DB_PASSWORD}'|base64 -d)
 printf "CREATE ROLE %s_app LOGIN PASSWORD '%s';\nCREATE DATABASE %s_db OWNER %s_app;\nREVOKE CONNECT ON DATABASE %s_db FROM PUBLIC;\n" "$n" "$pw" "$n" "$n" "$n" | k exec -i db-0 -- psql -v ON_ERROR_STOP=1 -U postgres
 k exec -i db-0 -- pg_restore -U postgres --role=${n}_app --no-owner --no-acl -e -d ${n}_db < "$b/$n.dump"
done
python3 - "$b/rabbit.json" <<'PY' | k exec -i rabbitmq-0 -- sh -c 'cat >/tmp/shop-defs.json && rabbitmqctl import_definitions /tmp/shop-defs.json'
import json,sys
d=json.load(open(sys.argv[1]))
print(json.dumps({k:d[k] for k in ['queues','exchanges','bindings']}))
PY
k exec rabbitmq-0 -- rabbitmqctl list_queues name messages
echo RESTORED
