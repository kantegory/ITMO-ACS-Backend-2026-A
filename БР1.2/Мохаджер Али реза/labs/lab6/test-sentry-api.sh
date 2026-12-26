#!/bin/bash
set -eu
cd /opt/carpetshop
p=services/catalog-service/src/controllers/carpets.controller.ts
c=carpetshop-catalog-service-1
url=http://10.0.2.15:8085/api/v1/carpets
hash(){ docker exec "$c" sha256sum "/app/$p" | cut -d' ' -f1; }
orig=$(sha256sum "$p" | cut -d' ' -f1)
test "$(hash)" = "$orig"
waitok(){
 for i in {1..60}; do
 if docker exec carpetshop-api-gateway-1 wget -qO- http://catalog-service:3002/health >/dev/null; then return; fi
 sleep 1
 done
 return 1
}
restore(){
 docker cp "$p" "$c:/app/$p"
 docker restart "$c" >/dev/null
 waitok
 test "$(hash)" = "$orig"
 echo "Restored SHA256 $orig"
 curl -fsS -o /dev/null -w "After HTTP %{http_code}\n" "$url"
}
k=lab6-sentry-$(date +%s)
date -u
curl -fsS -o /dev/null -w "Before HTTP %{http_code}\n" "$url"
trap restore EXIT
docker exec "$c" sed -i "s/const qb = dataSource/if (material === '$k') throw new Error('Controlled API test'); const qb = dataSource/" "/app/$p" || exit 1
test "$(hash)" != "$orig"
docker restart "$c" >/dev/null
waitok
code=$(curl -sS --max-time 15 -o /dev/null -w "%{http_code}" "$url?material=$k")
echo "GET /api/v1/carpets?material=$k HTTP $code"
test "$code" = 500
sleep 6
