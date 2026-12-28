#!/usr/bin/env bash
set -euo pipefail
umask 077
cd ~/lr7
exec 9>switch.lock
flock -n 9
site=$(readlink -f /etc/nginx/sites-enabled/carpetshop)
old=backups/20261227T192516Z/host.conf
sudo cmp "$site" "$old"
grep -q '127.0.0.1:8000' "$old"
reload(){ sudo tee "$site" < "$1" >/dev/null && sudo nginx -t && sudo systemctl reload nginx; }
trap 'reload "$old"; echo SWITCH_ABORTED' ERR
sed '/location \/api\/v1\/ {/a\        if ($request_method !~ ^(GET|HEAD|OPTIONS)$) { return 503; }' "$old" > hold.conf
reload hold.conf
sleep 3
timeout 75 bash compare.sh
sed 's/127.0.0.1:8000/10.128.0.8:30080/g' hold.conf > check.conf
reload check.conf
sleep 2
curl -fsS --max-time 8 'http://127.0.0.1/api/v1/carpets?test=lr7-switch' | python3 -c 'import json,sys;assert isinstance(json.load(sys.stdin)["items"],list)'
sudo kubectl -n carpetshop logs deploy/api-gateway --tail=80 | grep 'lr7-switch.* 200 '
sed 's/127.0.0.1:8000/10.128.0.8:30080/g' "$old" > active.conf
reload active.conf
trap - ERR
echo SWITCH_OK
sleep 3
curl -fsS --max-time 8 'http://127.0.0.1/api/v1/carpets?test=lr7-active'
echo
names=()
for n in api-gateway cart-service review-service identity-service order-service catalog-service rabbitmq db;do names+=("carpetshop-$n-1");done
docker inspect -f '{{.Name}} {{.HostConfig.RestartPolicy.Name}}' "${names[@]}" >old-restart.txt
docker update --restart=no "${names[@]}" >/dev/null
docker stop "${names[@]:0:6}"
docker stop "${names[@]:6}"
curl -fsS --max-time 8 'http://127.0.0.1/api/v1/carpets?test=lr7-after'
echo COMPLETE
