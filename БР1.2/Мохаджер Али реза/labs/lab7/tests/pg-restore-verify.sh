#!/usr/bin/env bash
set -euo pipefail
umask 077
cd ~/lr7
k(){ sudo -n kubectl -n carpetshop "$@"; }
pg(){ k exec db-0 -- "$@"; }
api(){ curl -fsS -m 8 -o /dev/null -w 'Catalog HTTP %{http_code}\n' http://127.0.0.1/api/v1/carpets; }
api
stamp=$(date -u +%Y%m%dT%H%M%SZ)
fresh="$PWD/backups/pg-$stamp"
mkdir "$fresh"
echo "Backup $fresh"
names=(identity catalog cart order review)
for n in "${names[@]}";do
 pg pg_dump -U postgres -Fc "${n}_db" > "$fresh/$n.dump"
done
pg pg_dumpall -U postgres --roles-only --no-role-passwords > "$fresh/roles-no-passwords.sql"
(cd "$fresh";sha256sum *.dump *.sql > SHA256SUMS)
current=''
cleanup(){
 if [[ "$current" =~ ^lr7_dr_[0-9a-f]{16}$ ]];then
  pg dropdb -U postgres "$current" || return 1
  current=''
 fi
}
trap cleanup EXIT
digest(){
 if [[ "$mode" == --data-only ]];then
  python3 -c '
import sys,hashlib
table=None
blocks=[]
for line in sys.stdin.buffer:
 if table is not None:
  if line.rstrip(b"\r\n")==b"\\.":
   blocks.append((table,sorted(rows)))
   table=None
  else: rows.append(line)
 elif line.startswith(b"COPY "):
  table=line
  rows=[]
 elif line.startswith(b"SELECT pg_catalog.setval"): blocks.append((line,[]))
 elif line.strip() and not line.startswith((b"--",b"SET ",b"SELECT pg_catalog.set_config",b"\\restrict",b"\\unrestrict")): raise ValueError("unexpected dump format")
assert table is None and blocks
print(hashlib.sha256(repr(sorted(blocks)).encode()).hexdigest(),sum(len(r) for _,r in blocks))'
 return
 fi
 sed -E '/^\\(un)?restrict /d;/^--/d;/^[[:space:]]*$/d' | sha256sum |cut -d' ' -f1; }
for dir in "$PWD/backups/20261227T192516Z" "$fresh"; do
 echo "Source $(basename "$dir")"
 age=$(( $(date +%s) - $(stat -c %Y "$dir/SHA256SUMS") ))
 echo "Backup age $age seconds"
 start=$SECONDS
 (cd "$dir";sha256sum -c SHA256SUMS >/dev/null)
 echo "SHA256SUMS OK"
 for n in "${names[@]}"; do
  file="$dir/$n.dump"
  target=lr7_dr_$(openssl rand -hex 8)
  pg createdb -U postgres -T template0 -O "${n}_app" "$target"
  current=$target
  pg psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -qc "REVOKE CONNECT ON DATABASE $target FROM PUBLIC"
  k exec -i db-0 -- pg_restore -U postgres --no-owner --no-acl --role="${n}_app" --single-transaction -d "$target" < "$file"
  tables=$(pg psql -X -U postgres -d "$target" -Atc "select count(*) from pg_tables where schemaname='public'")
  (( tables > 0 ))
  for mode in --schema-only --data-only;do
   a=$(k exec -i db-0 -- pg_restore --no-owner --no-acl "$mode" -f - < "$file" |digest)
   b=$(pg pg_dump -U postgres --no-owner --no-acl "$mode" "$target" |digest)
   if [[ "$a" != "$b" ]];then echo "Mismatch $n $mode";exit 1;fi
  done
  echo "$n -> $target tables=$tables rows=${a#* } schema+data OK"
  cleanup
 done
 echo "5/5 restored and verified in $((SECONDS-start))s"
done
api
pg psql -X -U postgres -Atc "select 'Remaining test databases: '||count(*) from pg_database where datname ~ '^lr7_dr_[0-9a-f]{16}$'"
echo POSTGRES_RESTORE_OK
