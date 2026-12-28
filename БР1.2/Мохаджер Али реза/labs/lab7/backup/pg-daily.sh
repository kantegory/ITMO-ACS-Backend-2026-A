#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/lr7/backups"
exec 9>.pg-daily.lock
flock -n 9 || exit 1
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp -d .pending-XXXXXXXX)
k(){ sudo -n /usr/local/bin/kubectl -n carpetshop exec "$@"; }
for n in identity catalog cart order review; do
 k db-0 -- pg_dump -U postgres -Fc "${n}_db" > "$tmp/$n.dump"
 k -i db-0 -- pg_restore -l < "$tmp/$n.dump" >/dev/null
done
k db-0 -- pg_dumpall -U postgres --roles-only --no-role-passwords > "$tmp/roles-no-passwords.sql"
(cd "$tmp";sha256sum *.dump roles-no-passwords.sql > SHA256SUMS;sha256sum -c SHA256SUMS)
mv -T "$tmp" "daily-$stamp"
echo "DAILY_PG_OK daily-$stamp"
