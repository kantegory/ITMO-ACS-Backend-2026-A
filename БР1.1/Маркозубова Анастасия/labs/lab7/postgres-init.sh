#!/usr/bin/env bash
set -euo pipefail

for name in auth profile resume vacancy application reference; do
  key="DB_${name^^}_PASSWORD"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v "role=$name" -v "db=${name}_db" -v "pwd=${!key}" <<'SQL'
CREATE ROLE :"role" LOGIN PASSWORD :'pwd';
CREATE DATABASE :"db" OWNER :"role";
REVOKE CONNECT ON DATABASE :"db" FROM PUBLIC;
SQL
done
