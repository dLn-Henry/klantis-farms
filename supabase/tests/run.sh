#!/usr/bin/env bash
# Runs the permission test-suites against THROWAWAY local Postgres databases
# (never your Supabase project). Needs a local server you can `createdb` on:
#     export PGHOST=localhost PGUSER=postgres      # and PGPASSWORD if needed
#
#  suite 0018  DB built 0001..0017, seeded with single-role members (the shape
#              of a real pre-0018 database), then 0018 applied, then tested.
#  suite 0019  same start, then 0018 + 0019 applied, extra people seeded, tested.
#
# Supabase's own pieces (auth schema, roles, storage tables) are stubbed in
# stub_supabase.sql -- enough for RLS and trigger logic to behave the same.
set -euo pipefail
rm -f /tmp/full_klantis_test*.txt
cd "$(dirname "$0")/.."
for r in anon authenticated service_role; do
  psql -q -d postgres -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='$r') then create role $r nologin $( [ $r = service_role ] && echo bypassrls ); end if; end \$\$"
done

build() {  # $1 = db name, $2 = last migration number to apply (inclusive)
  psql -q -d postgres -c "drop database if exists $1" -c "create database $1"
  local P="psql -q -v ON_ERROR_STOP=1 -d $1"
  $P -f tests/stub_supabase.sql
  for f in $(ls migrations/*.sql | sort); do
    n=$(basename "$f" | cut -c1-4)
    [ "$n" -le 0017 ] && $P -f "$f" 2>&1 | grep -v NOTICE || true
  done
  $P -f tests/0018_seed.sql
  for f in $(ls migrations/*.sql | sort); do
    n=$(basename "$f" | cut -c1-4)
    if [ "$n" -ge 0018 ] && [ "$n" -le "$2" ]; then $P -f "$f" 2>&1 | grep -v NOTICE || true; fi
  done
}
run_suite() {  # $1 = db, $2.. = sql files (harness first)
  local db=$1; shift
  cat "$@" > /tmp/klantis_suite.sql
  psql -q -d "$db" -f /tmp/klantis_suite.sql 2>&1 \
    | tee "/tmp/full_$db.txt" \
    | sed 's/^psql:[^ ]* *//; s/^NOTICE:  //' | grep -E '^(PASS|FAIL)' || true
}

TOTAL_PASS=0; TOTAL_FAIL=0
echo "### suite 0018"; build klantis_test18 0018
run_suite klantis_test18 tests/0018_permissions.test.sql | tee /tmp/r18.txt
echo "### suite 0019"; build klantis_test19 0019
psql -q -v ON_ERROR_STOP=1 -d klantis_test19 -f tests/0019_seed.sql
run_suite klantis_test19 tests/harness.sql tests/0019_boundaries.test.sql | tee /tmp/r19.txt
echo "### suite 0020"; build klantis_test20 0020
psql -q -v ON_ERROR_STOP=1 -d klantis_test20 -f tests/0019_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test20 -f tests/0020_seed.sql
run_suite klantis_test20 tests/harness.sql tests/0020_site.test.sql | tee /tmp/r20.txt
echo "### suite 0021"; build klantis_test21 0021
psql -q -v ON_ERROR_STOP=1 -d klantis_test21 -f tests/0019_seed.sql
run_suite klantis_test21 tests/harness.sql tests/0021_preferences.test.sql | tee /tmp/r21.txt
echo "### suite 0022"; build klantis_test22 0022
psql -q -v ON_ERROR_STOP=1 -d klantis_test22 -f tests/0022_seed.sql
run_suite klantis_test22 tests/harness.sql tests/0022_tasks.test.sql | tee /tmp/r22.txt
echo "### suite 0029"; build klantis_test29 0030
psql -q -v ON_ERROR_STOP=1 -d klantis_test29 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test29 -f tests/0023_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test29 -f tests/0027_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test29 -f tests/0028_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test29 -f tests/0029_seed.sql
# Supabase blocks DELETE/UPDATE without WHERE on API requests (pg-safeupdate).
# When that extension is installed locally, the commerce suite runs under it.
SAFE=""
[ -f "$(pg_config --pkglibdir 2>/dev/null)/safeupdate.so" ] && SAFE="-c session_preload_libraries=safeupdate"
PGOPTIONS="$SAFE" run_suite klantis_test29 tests/harness.sql tests/0029_commerce.test.sql | tee /tmp/r29.txt
echo "### suite 0028"; build klantis_test28 0028
psql -q -v ON_ERROR_STOP=1 -d klantis_test28 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test28 -f tests/0023_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test28 -f tests/0027_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test28 -f tests/0028_seed.sql
run_suite klantis_test28 tests/harness.sql tests/0028_products.test.sql | tee /tmp/r28.txt
echo "### suite 0027"; build klantis_test27 0027
psql -q -v ON_ERROR_STOP=1 -d klantis_test27 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test27 -f tests/0023_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test27 -f tests/0027_seed.sql
run_suite klantis_test27 tests/harness.sql tests/0027_attendance.test.sql | tee /tmp/r27.txt
echo "### suite 0026"; build klantis_test26 0026
psql -q -v ON_ERROR_STOP=1 -d klantis_test26 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test26 -f tests/0023_seed.sql
run_suite klantis_test26 tests/harness.sql tests/0026_diary.test.sql | tee /tmp/r26.txt
echo "### suite 0025"; build klantis_test25 0025
psql -q -v ON_ERROR_STOP=1 -d klantis_test25 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test25 -f tests/0023_seed.sql
run_suite klantis_test25 tests/harness.sql tests/0025_overview.test.sql | tee /tmp/r25.txt
echo "### suite 0024"; build klantis_test24 0024
psql -q -v ON_ERROR_STOP=1 -d klantis_test24 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test24 -f tests/0023_seed.sql
run_suite klantis_test24 tests/harness.sql tests/0024_approvals.test.sql | tee /tmp/r24.txt
echo "### suite 0023"; build klantis_test23 0023
psql -q -v ON_ERROR_STOP=1 -d klantis_test23 -f tests/0022_seed.sql
psql -q -v ON_ERROR_STOP=1 -d klantis_test23 -f tests/0023_seed.sql
run_suite klantis_test23 tests/harness.sql tests/0023_notifications.test.sql | tee /tmp/r23.txt
echo "### suite 0031"; build klantis_test31 0031
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test31 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test31 tests/harness.sql tests/0031_delivery.test.sql | tee /tmp/r31.txt
echo "### suite 0032"; build klantis_test32 0032
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test32 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test32 tests/harness.sql tests/0032_marketplace.test.sql | tee /tmp/r32.txt
echo "### suite 0033"; build klantis_test33 0033
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test33 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test33 tests/harness.sql tests/0033_harvest_stock.test.sql | tee /tmp/r33.txt
echo "### suite 0034"; build klantis_test34 0034
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test34 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test34 tests/harness.sql tests/0034_traceability.test.sql | tee /tmp/r34.txt
echo "### suite 0036"; build klantis_test36 0036
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test36 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test36 tests/harness.sql tests/0036_livestock.test.sql | tee /tmp/r36.txt
echo "### suite 0037"; build klantis_test37 0037
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test37 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test37 tests/harness.sql tests/0037_documents.test.sql | tee /tmp/r37.txt
echo "### suite 0038"; build klantis_test38 0038
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test38 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test38 tests/harness.sql tests/0038_limits.test.sql | tee /tmp/r38.txt
echo "### suite 0039"; build klantis_test39 0039
for s in 0022 0023 0027 0028 0029; do psql -q -v ON_ERROR_STOP=1 -d klantis_test39 -f tests/${s}_seed.sql; done
PGOPTIONS="$SAFE" run_suite klantis_test39 tests/harness.sql tests/0039_guests.test.sql | tee /tmp/r39.txt
cat /tmp/r39.txt /tmp/r38.txt /tmp/r37.txt /tmp/r36.txt /tmp/r34.txt /tmp/r33.txt /tmp/r32.txt /tmp/r31.txt /tmp/r18.txt /tmp/r19.txt /tmp/r20.txt /tmp/r21.txt /tmp/r22.txt /tmp/r23.txt /tmp/r24.txt /tmp/r25.txt /tmp/r26.txt /tmp/r27.txt /tmp/r28.txt /tmp/r29.txt > /tmp/klantis_test_results.txt
echo "TOTAL: PASS=$(grep -c '^PASS' /tmp/klantis_test_results.txt) FAIL=$(grep -c '^FAIL' /tmp/klantis_test_results.txt || true)"
# A statement that crashes prints neither PASS nor FAIL, so it must not go unnoticed.
CRASHED=$(cat /tmp/full_klantis_test*.txt | grep -c 'ERROR:' || true)
if [ "$CRASHED" -gt 0 ]; then echo "CRASHED STATEMENTS: $CRASHED"; grep -H 'ERROR:' /tmp/full_klantis_test*.txt | head -20; exit 1; fi
