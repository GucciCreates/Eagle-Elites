#!/usr/bin/env bash
# Builds a throwaway database named "ops" from ops_stub_schema.sql, applies the
# migrations below in order, then runs ops_migrations_test.sh. The office's list
# import, the student dashboard's rides, phone alerts, the sign-up reminder, deleting an account, the office roles and the vans get a fresh one
# (import_setup.sh, then the other *_test.sh files). Exits non-zero
# if a migration fails or any check fails. Used by CI (.github/workflows/ci.yml).
#
# Never point this at a real project: it drops and recreates the "ops" database.
# Connection comes from the usual PG* variables; the default is a local
# Postgres on the /tmp socket, port 55432.
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-55432}" PGUSER="${PGUSER:-postgres}"

MIGRATIONS=(
  20261127030000_driver_operations
  20261127040000_admin_operations
  20261202000000_driver_app_v2
  20261203000000_student_app_v2
  20261204000000_admin_app_v2
  20261205000000_safety_and_seats
  20261206000000_extra_day_fees
  20261207000000_daily_time_rules
  20261208000000_van_location_trip_gate
  20261210000000_site_visits
  20261211000000_appeal_evidence
  20261212000000_app_errors
  20261213000000_receipt_transaction_guard
  20261214000000_runs
  20261215000000_score
  20261216000000_stop_setup
  20261217000000_fees_and_roles
  20261221000000_cnic_and_own_fee_dates
  20261222000000_longer_bookings
  20261223000000_sector_board
)

psql -q -v ON_ERROR_STOP=1 -d postgres -f supabase/tests/ops_stub_schema.sql >/dev/null
for name in "${MIGRATIONS[@]}"; do
  echo "apply $name"
  psql -q -v ON_ERROR_STOP=1 -d ops -f "supabase/migrations/$name.sql" >/dev/null
done
echo
out=$(bash supabase/tests/ops_migrations_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Database tests failed."; exit 1; }

echo
bash supabase/tests/import_setup.sh
out=$(bash supabase/tests/import_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Import tests failed."; exit 1; }

echo
out=$(bash supabase/tests/rides_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Ride tests failed."; exit 1; }

echo
out=$(bash supabase/tests/phone_alerts_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Phone alert tests failed."; exit 1; }

echo
out=$(bash supabase/tests/delete_account_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Delete account tests failed."; exit 1; }

echo
out=$(bash supabase/tests/signup_reminders_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Sign-up reminder tests failed."; exit 1; }

echo
out=$(bash supabase/tests/office_roles_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Office role tests failed."; exit 1; }

echo
out=$(bash supabase/tests/vans_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Van tests failed."; exit 1; }

echo
out=$(bash supabase/tests/payments_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Payment tests failed."; exit 1; }

echo
out=$(bash supabase/tests/tasks_test.sh)
echo "$out"
summary=$(tail -1 <<<"$out")
[[ "$summary" =~ ^[0-9]+\ passed,\ 0\ failed$ ]] || { echo "Office task tests failed."; exit 1; }
