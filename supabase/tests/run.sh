#!/usr/bin/env bash
# Runs the database tests against a throwaway local Postgres.
# Needs Postgres installed (initdb/pg_ctl on PATH or in /usr/lib/postgresql/*/bin).
set -euo pipefail
cd "$(dirname "$0")"
PGBIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1 || true)
export PATH="$PGBIN:$PATH"
DIR=$(mktemp -d)
trap 'pg_ctl -D "$DIR/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
initdb -D "$DIR/data" -U postgres >/dev/null
pg_ctl -D "$DIR/data" -o "-k $DIR -p 54329 -c listen_addresses=''" -l "$DIR/log" start >/dev/null
PSQL="psql -h $DIR -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
$PSQL -c 'create database t' >/dev/null
$PSQL -d t -f stub_supabase.sql >/dev/null
for f in ../migrations/*.sql; do $PSQL -d t -f "$f" >/dev/null; done
$PSQL -d t -f game_tests.sql
echo "All database tests passed"
