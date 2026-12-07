#!/usr/bin/env bash
# Prüft alle Migrationen und die Zugriffsregeln gegen ein frisches, temporäres
# Postgres. Braucht nur die Postgres-Programme (initdb, pg_ctl, psql), weder
# Docker noch ein Supabase-Konto. Aufruf: npm run test:db
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
[ -x "$PGBIN/initdb" ] || PGBIN="$(dirname "$(command -v initdb)")"

tmp="$(mktemp -d)"
port="${PGTESTPORT:-54329}"
# initdb läuft nicht als root; dann als Nutzer postgres.
as_pg=()
if [ "$(id -u)" = 0 ]; then
  as_pg=(runuser -u postgres --)
  chown postgres "$tmp"
fi
cleanup() {
  "${as_pg[@]}" "$PGBIN/pg_ctl" -D "$tmp/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

"${as_pg[@]}" "$PGBIN/initdb" -D "$tmp/data" -U postgres -A trust --locale=C.UTF-8 -E UTF8 >/dev/null
"${as_pg[@]}" "$PGBIN/pg_ctl" -D "$tmp/data" -l "$tmp/log" -w \
  -o "-k $tmp -c listen_addresses= -p $port" start >/dev/null

run() { "$PGBIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$tmp" -p "$port" -U postgres -d postgres "$@"; }

run -f "$here/supabase_stub.sql"
for m in "$root"/migrations/*.sql; do
  run -f "$m"
done
run -f "$here/rls_test.sql"
run -f "$here/saas_test.sql"
