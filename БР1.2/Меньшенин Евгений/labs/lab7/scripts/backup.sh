#!/usr/bin/env bash
set -euo pipefail
namespace=${NAMESPACE:-restaurant}
out=${1:?Provide a protected backup directory outside the cluster}
umask 077
mkdir -p "$out"
for db in auth restaurant availability booking feedback; do
  kubectl -n "$namespace" exec "${db}-db-0" -- \
    sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
    > "$out/${db}.dump"
done
echo 'Upload encrypted backups to separate storage and test restoration before relying on them.'
