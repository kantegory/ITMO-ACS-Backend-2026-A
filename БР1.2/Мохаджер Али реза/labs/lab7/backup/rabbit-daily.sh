#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/lr7/backups"
exec 9>.rabbit-daily.lock
flock -n 9 || exit 1
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp -d .rabbit-pending-XXXXXXXX)
sudo -n /usr/local/bin/kubectl -n carpetshop exec rabbitmq-0 -- sh -ec '
umask 077
file=$(mktemp /tmp/lr7-defs-XXXXXXXX)
trap "rm -f -- $file" EXIT
rabbitmqctl export_definitions "$file" >/dev/null
cat "$file"
' > "$tmp/definitions.json"
python3 - "$tmp/definitions.json" <<'PY'
import sys,json
d=json.load(open(sys.argv[1]))
for key in ['queues','exchanges','bindings','users','permissions','vhosts']:
 print(key,len(d[key]))
if not any(b['source']=='carpetshop.events' and b['destination']=='cart.order-events' and b['routing_key']=='order.created' and b['vhost']=='/' for b in d['bindings']):
 sys.exit('Missing order.created binding')
print('carpetshop.events -> order.created -> cart.order-events OK')
PY
(cd "$tmp";sha256sum definitions.json > SHA256SUMS;sha256sum -c SHA256SUMS)
mv -T "$tmp" "rabbit-$stamp"
echo "DAILY_RABBIT_OK rabbit-$stamp"
