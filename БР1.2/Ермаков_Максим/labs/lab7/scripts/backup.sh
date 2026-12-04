#!/usr/bin/env bash
# Run on the operator's computer, outside the cloud VM.
set -euo pipefail
umask 077

if [[ $# != 3 || ! -s $3 ]]; then
  printf 'Usage: %s SSH_HOST NEW_OUTPUT_DIRECTORY KEY_FILE\n' "$0" >&2
  exit 1
fi

host=$1
output=$2
key=$3
primary=$(ssh -o BatchMode=yes -- "$host" \
  "kubectl -n lab7 get cluster postgres -o jsonpath='{.status.currentPrimary}'")
[[ $primary =~ ^postgres-[0-9]+$ ]]
mkdir -- "$output"

for database in identity_db catalog_db menu_db reservation_db review_db; do
  file="$output/$database.dump.enc"
  if ! ssh -o BatchMode=yes -- "$host" \
    "kubectl -n lab7 exec $primary -- pg_dump --format=custom $database" \
    | openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 -pass "file:$key" -out "$file.part"; then
    rm -f -- "$file.part"
    exit 1
  fi
  mv -- "$file.part" "$file"
  printf '%s: encrypted backup saved\n' "$database"
done
