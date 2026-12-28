#!/usr/bin/env bash
set -euo pipefail
umask 077
cd ~/lr7
k(){ sudo kubectl -n carpetshop "$@"; }
test -d manifests
k apply --dry-run=server -f manifests >/dev/null
k apply -f manifests/00-policy.yaml -f manifests/01-services.yaml
docker exec carpetshop-api-gateway-1 cat /etc/nginx/conf.d/default.conf | k create configmap gateway-config --from-file=default.conf=/dev/stdin
docker exec carpetshop-catalog-service-1 cat services/shared/src/create-data-source.ts | sed 's/synchronize: true/synchronize: false/' > create-data-source.ts
grep -q 'synchronize: false' create-data-source.ts
k create configmap schema-config --from-file=create-data-source.ts
python3 - <<'PY'
import subprocess as s,json,secrets
def secret(name,env):
 data=dict(apiVersion="v1",kind="Secret",metadata=dict(name=name),stringData=env)
 s.run(["sudo","kubectl","-n","carpetshop","create","-f","-"],input=json.dumps(data).encode(),check=True)
pw=lambda:secrets.token_hex(24)
secret("db-auth",dict(POSTGRES_PASSWORD=pw()))
mq=pw()
secret("broker-auth",dict(RABBITMQ_DEFAULT_USER="shop",RABBITMQ_DEFAULT_PASS=mq))
for name in "identity catalog cart order review".split():
 n=name+"-service"
 orig=json.loads(s.check_output(["docker","inspect","carpetshop-"+n+"-1"]))[0]["Config"]["Env"]
 env={k:v for k,v in (x.split("=",1) for x in orig) if k in ["SERVICE_KEY","JWT_SECRET_KEY"]}
 env["DB_PASSWORD"]=pw()
 if name in ["order","cart"]:env["RABBITMQ_URL"]="amqp://shop:"+mq+"@rabbitmq:5672"
 secret(n+"-auth",env)
PY
k apply -f manifests/02-storage.yaml
k rollout status sts/db --timeout=180s
k rollout status sts/rabbitmq --timeout=180s
echo STORAGE_OK
