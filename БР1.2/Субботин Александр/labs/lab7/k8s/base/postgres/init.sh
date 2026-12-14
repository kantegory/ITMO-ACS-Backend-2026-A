#!/bin/sh
# создаёт БД сервисов и применяет миграции (ConfigMap postgres-migrations → /migrations)
set -e
for db in user property booking chat; do
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -c "CREATE DATABASE ${db}_db;"
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "${db}_db" -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";'
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "${db}_db" -f "/migrations/${db}.sql"
done
