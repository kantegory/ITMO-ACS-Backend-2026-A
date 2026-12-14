#!/usr/bin/env bash
# Run on the operator's computer with an encrypted catalog dump from backup.sh.
set -euo pipefail

if [[ $# != 3 || ! -s $2 || ! -s $3 ]]; then
  printf 'Usage: %s SSH_HOST ENCRYPTED_CATALOG_DUMP KEY_FILE\n' "$0" >&2
  exit 1
fi

host=$1
dump=$2
key=$3
primary=$(ssh -o BatchMode=yes -- "$host" \
  "kubectl -n lab7 get cluster postgres -o jsonpath='{.status.currentPrimary}'")
[[ $primary =~ ^postgres-[0-9]+$ ]]
scratch="lab7_restore_check_$(date +%s)_$$"
sql='SELECT count(*) FROM restaurants'

expected=$(ssh -o BatchMode=yes -- "$host" \
  "kubectl -n lab7 exec $primary -- psql -d catalog_db -Atc '$sql'")
[[ $expected =~ ^[1-9][0-9]*$ ]]
ssh -o BatchMode=yes -- "$host" \
  "kubectl -n lab7 exec $primary -- createdb --owner=maindb $scratch"
cleanup() {
  ssh -o BatchMode=yes -- "$host" \
    "kubectl -n lab7 exec $primary -- dropdb --if-exists $scratch"
}
trap cleanup EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$key" -in "$dump" \
  | ssh -o BatchMode=yes -- "$host" \
    "kubectl -n lab7 exec -i $primary -- pg_restore --exit-on-error --no-owner --role=maindb -d $scratch"
actual=$(ssh -o BatchMode=yes -- "$host" \
  "kubectl -n lab7 exec $primary -- psql -d $scratch -Atc '$sql'")

test "$expected" = "$actual"
printf 'Restore check for catalog_db: source=%s restaurants, restored=%s restaurants\n' "$expected" "$actual"
