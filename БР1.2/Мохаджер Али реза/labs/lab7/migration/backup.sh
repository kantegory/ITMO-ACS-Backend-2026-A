#!/usr/bin/env bash
set -euo pipefail
umask 077
cd ~/lr7
mkdir -p backups
dir=backups/$(date -u +%Y%m%dT%H%M%SZ)
mkdir "$dir"
cd "$dir"
pg(){ docker exec carpetshop-db-1 "$@"; }
pg pg_dumpall -U postgres --globals-only > roles.sql
for n in identity catalog cart order review; do
 pg pg_dump -U postgres -Fc ${n}_db > $n.dump
 docker exec -i carpetshop-db-1 pg_restore -l < $n.dump >/dev/null
done
docker exec carpetshop-rabbitmq-1 rabbitmqctl export_definitions /tmp/lr7-defs.json
docker exec carpetshop-rabbitmq-1 cat /tmp/lr7-defs.json > rabbit.json
python3 -c 'import json;d=json.load(open("rabbit.json"));print({k:len(d[k]) for k in ["queues","users","vhosts","exchanges","bindings"]})'
docker exec carpetshop-rabbitmq-1 rabbitmqctl list_queues name messages > queues.txt
cat queues.txt
grep -q '^cart.order-events[[:space:]]*0$' queues.txt
sudo cat /etc/nginx/sites-enabled/carpetshop > host.conf
docker exec carpetshop-api-gateway-1 cat /etc/nginx/conf.d/default.conf > gateway.conf
sha256sum *.dump roles.sql rabbit.json *.conf queues.txt > SHA256SUMS
sha256sum -c SHA256SUMS
echo "$PWD"
cd ../..
tar czf snapshot.tgz "$dir"
sha256sum snapshot.tgz
