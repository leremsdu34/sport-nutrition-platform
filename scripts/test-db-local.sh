#!/usr/bin/env bash
# Applique les migrations et lance les tests pgTAP sur un PostgreSQL local jetable,
# sans Docker. Prérequis : PostgreSQL 15+, pgTAP et pg_prove installés.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$(pg_config --bindir)"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
cleanup() { run "'$BIN/pg_ctl' -D '$TMP/data' -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
chmod 777 "$TMP"
run "'$BIN/initdb' -D '$TMP/data' -U postgres -A trust >/dev/null"
run "'$BIN/pg_ctl' -D '$TMP/data' -o '-p $PORT -k $TMP' -l '$TMP/log' -w start >/dev/null"
PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -f "$ROOT/scripts/db-shim/supabase-shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done
pg_prove -h "$TMP" -p "$PORT" -U postgres -d postgres "$ROOT"/supabase/tests/database/*.test.sql
