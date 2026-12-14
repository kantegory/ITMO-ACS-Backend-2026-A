#!/usr/bin/env bash
# Verify a dump and restore using only a new database with a synthetic record.
set -euo pipefail
umask 077

primary=$(kubectl -n lab7 get cluster postgres -o jsonpath='{.status.currentPrimary}')
[[ $primary =~ ^postgres-[0-9]+$ ]]
postgres=(kubectl -n lab7 exec "$primary" -c postgres --)
source_db="lab7_fixture_$(date +%s)_$$"
restore_db="${source_db}_restore"
scratch=$(mktemp -d /tmp/lab7-fixture.XXXXXX)
cleanup() {
  "${postgres[@]}" dropdb --if-exists "$restore_db" >/dev/null
  "${postgres[@]}" dropdb --if-exists "$source_db" >/dev/null
  rm -f -- "$scratch/fixture.dump.enc" "$scratch/key"
  rmdir -- "$scratch"
}
trap cleanup EXIT

"${postgres[@]}" createdb "$source_db"
"${postgres[@]}" createdb "$restore_db"
"${postgres[@]}" psql -d "$source_db" -v ON_ERROR_STOP=1 -c \
  "CREATE TABLE fixture (id integer PRIMARY KEY, label text NOT NULL); INSERT INTO fixture VALUES (1, 'synthetic-only');"

openssl rand -hex 32 > "$scratch/key"
"${postgres[@]}" pg_dump --format=custom "$source_db" \
  | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass "file:$scratch/key" -out "$scratch/fixture.dump.enc"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$scratch/key" -in "$scratch/fixture.dump.enc" \
  | kubectl -n lab7 exec -i "$primary" -c postgres -- pg_restore --exit-on-error -d "$restore_db"

value=$("${postgres[@]}" psql -d "$restore_db" -Atc 'SELECT id, label FROM fixture')
[[ $value == '1|synthetic-only' ]]
printf 'Restore fixture: %s\n' "$value"
