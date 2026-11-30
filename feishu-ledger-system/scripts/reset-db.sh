#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_NAME="${DB_NAME:-ledger_dev}"
DB_USER="${DB_USER:-ledger_app}"
DB_PASSWORD="${DB_PASSWORD:-ledger_dev}"
PSQL_USER="${PSQL_USER:-postgres}"

if ! pg_isready >/dev/null 2>&1; then
  echo "PostgreSQL 未运行，请先启动数据库（例如：pg_ctlcluster 16 main start）"
  exit 1
fi

echo "==> Ensuring role ${DB_USER}"
su "${PSQL_USER}" -c "psql -v ON_ERROR_STOP=1 -tAc \"SELECT 1 FROM pg_roles WHERE rolname='${DB_USER}'\"" \
  | grep -q 1 || su "${PSQL_USER}" -c "psql -v ON_ERROR_STOP=1 -c \"CREATE ROLE ${DB_USER} LOGIN PASSWORD '${DB_PASSWORD}'\""

echo "==> Recreating database ${DB_NAME}"
su "${PSQL_USER}" -c "psql -d postgres -v ON_ERROR_STOP=1 -c \"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='${DB_NAME}' AND pid <> pg_backend_pid();\"" >/dev/null
su "${PSQL_USER}" -c "dropdb --if-exists ${DB_NAME}"
su "${PSQL_USER}" -c "createdb -O ${DB_USER} ${DB_NAME}"

echo "==> Local roles/type"
PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -U "${DB_USER}" -d "${DB_NAME}" \
  -v ON_ERROR_STOP=1 -f "${ROOT_DIR}/db/local_setup.sql"

echo "==> Business schema"
PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -U "${DB_USER}" -d "${DB_NAME}" \
  -v ON_ERROR_STOP=1 -c "SET app.user_id = 'ou_admin';" -f "${ROOT_DIR}/db/schema.sql"

echo "==> Demo data"
PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -U "${DB_USER}" -d "${DB_NAME}" \
  -v ON_ERROR_STOP=1 -f "${ROOT_DIR}/db/seed.sql"

echo "==> Done: ${DB_NAME}"
