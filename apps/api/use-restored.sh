#!/usr/bin/env bash
# Puts the database `make restore` left beside the live one in its place, after
# asking. The live one is kept as <database>_replaced, never dropped. Called by
# the Makefile with the database's name.
set -euo pipefail

live=$1
restored=${live}_restore
replaced=${live}_replaced

# </dev/null: the answer to the question is for this script.
psql() {
  docker compose exec -T db sh -c \
    'psql -U "$POSTGRES_USER" -v ON_ERROR_STOP=1 "$@"' psql "$@" </dev/null
}
exists() {
  [ "$(psql -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '$1'")" = 1 ]
}

exists "$restored" || { echo "No $restored: run make api/restore first." >&2
  exit 1; }
if exists "$replaced"; then
  echo "$replaced is still here from another time: look at it and drop it" \
    "first." >&2
  exit 1
fi

for database in "$live" "$restored"; do
  echo "$database:"
  psql -d "$database" -c 'SELECT
    (SELECT count(*) FROM "User") AS users,
    (SELECT max("createdAt") FROM "User") AS last_sign_up'
done
read -rp "Use $restored as $live? What $live has and it doesn't stops \
showing. Type $live to go on: " answer || true
[ "$answer" = "$live" ] || { echo "Nothing changed."; exit 1; }

production() { [ "${NODE_ENV:-}" = production ]; }

if production; then docker compose stop api; fi
# Both or neither: with no transaction for it, the first is undone by hand.
psql -d postgres -qc "SELECT pg_terminate_backend(pid) FROM pg_stat_activity
    WHERE datname IN ('$live', '$restored')" \
  -c "ALTER DATABASE \"$live\" RENAME TO \"$replaced\"" >/dev/null
if ! psql -d postgres -qc \
  "ALTER DATABASE \"$restored\" RENAME TO \"$live\""; then
  psql -d postgres -qc "ALTER DATABASE \"$replaced\" RENAME TO \"$live\""
  if production; then docker compose start api; fi
  echo "Nothing changed." >&2
  exit 1
fi
# A backup may be from before the last migration.
if production; then
  docker compose run --rm migrate </dev/null
  docker compose start api
fi
echo "Done. The one before is kept as $replaced."
