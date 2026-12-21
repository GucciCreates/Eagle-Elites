#!/usr/bin/env bash
# Saving and undoing an import, against the database import_setup.sh builds.
# supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf '%s0000000-0000-0000-0000-%012d' "$1" "$2"; }
# Everything an import touches, as one fingerprint.
state() { q "select md5(coalesce(string_agg(x, '' order by x), '')) from (
  select t || k || j::text x from import_state(array(select id from profiles)) union all select 'rr' || to_jsonb(r)::text from run_riders r
  union all select 'rs' || (to_jsonb(s) - 'id')::text from run_stops s union all select 'rt' || to_jsonb(t)::text from run_trips t) z"; }
ADMIN=$(q "select id from admin_users limit 1")
SEC=$(id a 101); UNI=$(id a 102); HOME1=$(id a 103); ST1=$(id a 104); ST2=$(id a 105); SH1=$(id a 106); SH2=$(id a 107); VAN=$(id a 108); DRV=$(id a 109); R1=$(id a 110); R2=$(id a 111); SH3=$(id a 112); ST3=$(id a 113)
I1=$(id b 1); I2=$(id b 2); I3=$(id b 3)
EMPTY='{"sectors":[],"universities":[],"home_routes":[],"stops":[],"links":[],"shifts":[],"vans":[],"drivers":[],"riders":[],"rides":[]}'
prepare() { q "insert into imports (id, created_by, accounts) values ('$1', '$ADMIN', '$2')"; }
# As the app's server calls it: the service role, through the API.
AS="set role service_role; select set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false) is null;"
server() { q "$AS $1" | sed 1d; }
save() { server "select save_import('$1', '$2'::jsonb || '$3'::jsonb)"; }
rider() { # id, name, stop, due, new
  echo "{\"id\":\"$1\",\"name\":\"$2\",\"phone\":\"+923000000011\",\"email\":\"$1@example.com\",\"gender\":\"female\",\"route_id\":\"$UNI\",\"stop_id\":\"$3\",\"institution\":\"Import Uni\",\"group_id\":null,\"kind\":\"student\",\"ac\":false,\"fee_start\":\"$(q "select pk_today()")\",\"fee_due\":\"$4\",\"guardian\":null,\"relation\":null,\"guardian_phone\":null,\"is_new\":$5}"; }
ride() { # rider, departure shift
  local d="{\"route\":\"$HOME1\",\"arrival\":\"$SH1\",\"departure\":\"$2\"}"
  echo "{\"student_id\":\"$1\",\"name\":\"Rider\",\"kind\":\"month\",\"from\":\"$(q "select pk_today() + 1")\",\"days\":{\"1\":$d,\"2\":$d,\"3\":$d,\"4\":$d,\"5\":$d,\"6\":$d,\"7\":$d}}"; }
DUE=$(q "select pk_today() + 20"); DUE2=$(q "select pk_today() + 25")
LISTS="{\"sectors\":[{\"id\":\"$SEC\",\"name\":\"Import Sector\"}],
 \"universities\":[{\"id\":\"$UNI\",\"name\":\"Import Uni\",\"price\":10000,\"sector_id\":\"$SEC\",\"is_new\":true}],
 \"home_routes\":[{\"id\":\"$HOME1\",\"name\":\"Import Route\",\"area_id\":null,\"is_new\":true}],
 \"stops\":[{\"id\":\"$ST1\",\"home_route_id\":\"$HOME1\",\"name\":\"Import Stop 1\",\"position\":1,\"minutes\":0,\"is_new\":true},{\"id\":\"$ST2\",\"home_route_id\":\"$HOME1\",\"name\":\"Import Stop 2\",\"position\":2,\"minutes\":10,\"is_new\":true}],
 \"links\":[{\"home_route_id\":\"$HOME1\",\"sector_id\":\"$SEC\",\"minutes\":50}],
 \"shifts\":[{\"id\":\"$SH1\",\"sector_id\":\"$SEC\",\"leg\":\"morning\",\"name\":\"1st shift\",\"time\":\"08:00\",\"weekdays\":null,\"active\":true,\"is_new\":true},{\"id\":\"$SH2\",\"sector_id\":\"$SEC\",\"leg\":\"evening\",\"name\":\"1st departure\",\"time\":\"14:00\",\"weekdays\":null,\"active\":true,\"is_new\":true}],
 \"vans\":[{\"id\":\"$VAN\",\"number\":\"IMP-1\",\"type\":\"coaster\",\"seats\":28,\"home_route_id\":\"$HOME1\",\"sector_id\":null,\"is_new\":true}],
 \"drivers\":[{\"id\":\"$DRV\",\"name\":\"Import Driver\",\"phone\":\"+923000000001\",\"email\":\"d@example.com\",\"cnic\":null,\"van_id\":\"$VAN\",\"licence\":null,\"is_new\":true}],
 \"riders\":[$(rider "$R1" "Import Rider" "$ST1" "$DUE" true)], \"rides\":[$(ride "$R1" "$SH2")]}"
ACC1="[{\"id\":\"$R1\",\"kind\":\"rider\"},{\"id\":\"$DRV\",\"kind\":\"driver\"}]"

echo "--- Who may use it"
for role in anon authenticated; do
  fails "$role can't save an import" "$(q "set role $role; select save_import('$I1', '{}')")" "permission denied"
  fails "$role can't undo one" "$(q "set role $role; select undo_import('$I1', null)")" "permission denied"
  fails "$role can't read them" "$(q "set role $role; select * from imports")" "permission denied"
done
check "the server can call both" "t" "$(q "select has_function_privilege('service_role', 'save_import(uuid, jsonb)', 'execute') and has_function_privilege('service_role', 'undo_import(uuid, uuid)', 'execute')")"

echo "--- All or nothing"
BEFORE=$(state)
prepare "$I1" "$ACC1"
BAD="{\"rides\":[$(ride "$R1" "$SH3")]}"
fails "a ride on a shift that isn't there stops everything, with the rider's name" "$(save "$I1" "$LISTS" "$BAD")" "Rider: their home route has no van"
check "nothing at all was saved" "$BEFORE" "$(state)"
check "and it can still be tried" "preparing" "$(q "select status from imports where id = '$I1'")"

echo "--- Saving"
check "the lists are saved" "1" "$(save "$I1" "$LISTS" '{}' | grep -c '"riders_saved": 1')"
check "the app made the runs" "2" "$(q "select count(*) from runs where home_route_id = '$HOME1' and active")"
check "the rider is active, on their stop, with their fee date" "active|$ST1|$DUE" "$(q "select status, pickup_point_id, fee_due_date from profiles where id = '$R1'")"
check "their rides are booked" "t" "$(q "select count(*) >= 25 from weekly_schedules where student_id = '$R1' and morning_run_id is not null and evening_run_id is not null")"
check "the driver has the van" "$VAN" "$(q "select usual_vehicle_id from drivers where id = '$DRV'")"
check "it is on the activity log" "1" "$(q "select count(*) from admin_activity_log where action = 'Imported lists'")"
fails "the same import can't be saved twice" "$(save "$I1" "$LISTS" '{}')" "already finished"
MIDDLE=$(state)

echo "--- A second import over people already here"
prepare "$I2" "[{\"id\":\"$R2\",\"kind\":\"rider\"}]"
CHANGES="{\"universities\":[{\"id\":\"$UNI\",\"name\":\"Import Uni\",\"price\":12000,\"sector_id\":\"$SEC\",\"is_new\":false}],
 \"stops\":[{\"id\":\"$ST3\",\"home_route_id\":\"$HOME1\",\"name\":\"Import Stop 3\",\"position\":3,\"minutes\":20,\"is_new\":true},{\"id\":\"$ST2\",\"home_route_id\":\"$HOME1\",\"name\":\"Import Stop 2\",\"position\":2,\"minutes\":12,\"is_new\":false}],
 \"shifts\":[{\"id\":\"$SH3\",\"sector_id\":\"$SEC\",\"leg\":\"evening\",\"name\":\"2nd departure\",\"time\":\"17:00\",\"weekdays\":null,\"active\":true,\"is_new\":true}],
 \"vans\":[{\"id\":\"$VAN\",\"number\":\"IMP-1\",\"type\":\"hiace\",\"seats\":17,\"home_route_id\":\"$HOME1\",\"sector_id\":\"$SEC\",\"is_new\":false}],
 \"riders\":[$(rider "$R1" "Import Rider" "$ST3" "$DUE2" false),$(rider "$R2" "Second Rider" "$ST2" "$DUE" true)], \"rides\":[$(ride "$R1" "$SH3"),$(ride "$R2" "$SH3")]}"
check "it saves" "1" "$(save "$I2" "$EMPTY" "$CHANGES" | grep -c '"riders_saved": 2')"
check "the rider moved to the new stop and departure" "t" "$(q "select bool_and(w.pickup_point_id = '$ST3' and r.shift_id = '$SH3') from weekly_schedules w join runs r on r.id = w.evening_run_id where w.student_id = '$R1'")"
fails "the older import can't be undone first" "$(server "select undo_import('$I1', '$ADMIN')")" "newer import"

echo "--- Undo"
q "insert into run_trips (run_id, run_date, leg, name, coaster_id, driver_id, started_at) select id, pk_today(), leg, name, '$VAN', '$DRV', clock_timestamp() from runs where shift_id = '$SH3' limit 1" >/dev/null
fails "not after a van has left" "$(server "select undo_import('$I2', '$ADMIN')")" "already driven"
q "delete from run_trips where coaster_id = '$VAN'" >/dev/null
check "undo works" "0" "$(server "select undo_import('$I2', '$ADMIN') ->> 'left'")"
check "everything is exactly as before the second import" "$MIDDLE" "$(state)"
fails "it can't be undone twice" "$(server "select undo_import('$I2', '$ADMIN')")" "already been undone"
prepare "$I3" "[]"
save "$I3" "$EMPTY" "{\"vans\":[{\"id\":\"$VAN\",\"number\":\"IMP-1\",\"type\":\"hiace\",\"seats\":17,\"home_route_id\":\"$HOME1\",\"sector_id\":null,\"is_new\":false}]}" >/dev/null
q "update coasters set seat_capacity = 20 where id = '$VAN'" >/dev/null
check "something changed by hand since is left alone, and counted" "1" "$(server "select undo_import('$I3', '$ADMIN') ->> 'left'")"
check "the hand change stays, the rest goes back" "coaster|20" "$(q "select vehicle_type, seat_capacity from coasters where id = '$VAN'")"
q "update coasters set seat_capacity = 28 where id = '$VAN'" >/dev/null
q "insert into profiles (id, full_name, status, role) values ('$(id c 1)', 'Later Rider', 'pending', 'student'); update profiles set requested_route_id = '$UNI' where id = '$(id c 1)'" >/dev/null
fails "not while someone else uses the new university" "$(server "select undo_import('$I1', '$ADMIN')")" "Later Rider uses"
q "delete from profiles where id = '$(id c 1)'" >/dev/null
check "the first import can be undone too" "0" "$(server "select undo_import('$I1', '$ADMIN') ->> 'left'")"
check "and the database is exactly as it started" "$BEFORE" "$(state)"
check "no personal details are kept after an undo" "0" "$(q "select count(*) from imports where changes is not null and status = 'undone'")"

echo "--- The migration itself"
check "it can be run twice" "" "$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20261229000000_import.sql 2>&1 | grep -v NOTICE)"
check "the rollback works" "" "$($P -v ON_ERROR_STOP=1 -f supabase/rollback/20261229000000_import_rollback.sql 2>&1 | grep -v NOTICE)"
check "and it can be applied again" "" "$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20261229000000_import.sql 2>&1 | grep -v NOTICE)"
echo
echo "$pass passed, $fail failed"
