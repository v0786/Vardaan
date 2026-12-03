#!/usr/bin/env bash
set -euo pipefail

# Rehearse a native logical backup and restore in two disposable databases.
# Requires a non-root user and PostgreSQL server plus client binaries on PATH.
repository="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
shopt -s nullglob
migrations=("$repository"/supabase/migrations/*.sql)
tests=("$repository"/supabase/tests/*.sql)

if (( ${#migrations[@]} == 0 || ${#tests[@]} == 0 )); then
    echo "Expected SQL migrations in supabase/migrations and verification SQL in supabase/tests." >&2
    exit 1
fi

for executable in initdb pg_ctl createdb psql pg_dump pg_restore; do
    if ! command -v "$executable" >/dev/null; then
        echo "Missing PostgreSQL executable: $executable" >&2
        exit 1
    fi
done

scratch="$(mktemp -d /tmp/vardaan-restore.XXXXXXXX)"
cleanup() {
    local status=$?
    trap - EXIT
    if [[ -f "$scratch/data/postmaster.pid" ]]; then
        if ! pg_ctl -D "$scratch/data" stop -m fast >/dev/null; then
            echo "Could not stop the disposable database at $scratch; preserving its files." >&2
            exit 1
        fi
    fi
    rm -rf -- "$scratch"
    exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Explicit connection parameters and a private Unix socket prevent matching
# the caller's configured database or connecting to a hosted database.
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
export PGHOST="$scratch" PGPORT=5432 PGUSER=vardaan_restore_admin

initdb -D "$scratch/data" --username="$PGUSER" --auth=trust --no-locale --encoding=UTF8 >/dev/null
if ! pg_ctl -D "$scratch/data" -l "$scratch/postgres.log" \
    -o "-c listen_addresses='' -c unix_socket_directories=$scratch -p $PGPORT" -w start >/dev/null; then
    cat "$scratch/postgres.log" >&2
    exit 1
fi

createdb vardaan_source
createdb vardaan_restored

for migration in "${migrations[@]}"; do
    psql -X --single-transaction -v ON_ERROR_STOP=1 -d vardaan_source -f "$migration" >/dev/null
done

# Insert a durable sentinel; verification suites may roll their fixtures back.
psql -X -v ON_ERROR_STOP=1 -d vardaan_source >/dev/null <<'SQL'
INSERT INTO vardaan.organizations (id, slug, display_name, country_code, time_zone, default_currency)
VALUES ('723fe920-5822-4c1f-8e67-5a151a71c948', 'restore-rehearsal', 'Synthetic restore rehearsal', 'IN', 'Asia/Kolkata', 'INR');
SQL

verify() {
    local database="$1"
    local test_file
    for test_file in "${tests[@]}"; do
        echo "Checking $database with $(basename -- "$test_file")"
        psql -X -v ON_ERROR_STOP=1 -d "$database" -f "$test_file"
    done
}

verify vardaan_source
if [[ "${1:-}" == "--app" ]]; then
    PGDATABASE=vardaan_source node --test "$repository/tests/foundation.integration.mjs"
fi
pg_dump --format=custom --file="$scratch/source.dump" vardaan_source
pg_restore --exit-on-error --single-transaction --dbname=vardaan_restored "$scratch/source.dump"

psql -X -v ON_ERROR_STOP=1 -d vardaan_restored >/dev/null <<'SQL'
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT FROM vardaan.organizations
        WHERE id = '723fe920-5822-4c1f-8e67-5a151a71c948'
          AND slug = 'restore-rehearsal'
          AND display_name = 'Synthetic restore rehearsal'
          AND country_code = 'IN'
          AND time_zone = 'Asia/Kolkata'
          AND default_currency = 'INR'
    ) THEN
        RAISE EXCEPTION 'Synthetic organization did not survive the restore';
    END IF;
END;
$$;
SQL

verify vardaan_restored

echo "PASS: Native PostgreSQL logical backup, restore, and post-restore verification."
