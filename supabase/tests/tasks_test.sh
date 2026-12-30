#!/usr/bin/env bash
# Tasks with a date, saved van setups and a whole departure's vans at once
# (20270108000000_office_tasks.sql). supabase/tests/run.sh runs it last.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'f3000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
M=supabase/migrations/20270108000000_office_tasks.sql
r=$($P -v ON_ERROR_STOP=1 -f $M 2>&1 | grep ERROR); check "it goes on" "" "$r"
OPS=$(id 1); ACC=$(id 2); A=$(id 11); B=$(id 12); C=$(id 13); D1=$(id 41); V1=$(id 51); V2=$(id 52); OFF=$(id 53)
q "set session_replication_role = replica; insert into auth.users select x::uuid from unnest(array['$A','$B','$C']) x;
insert into admin_users (id, staff_role) values ('$OPS', 'operations'), ('$ACC', 'accounts');
insert into profiles (id, full_name, status, role) values ('$A', 'Task A', 'active', 'student'), ('$B', 'Task B', 'active', 'student'), ('$C', 'Task C', 'active', 'student');
insert into ride_times (id, kind, ride_time, closes_at) values ('$D1', 'departure', '23:53', '23:50');
insert into coasters (id, coaster_number, vehicle_type, seat_capacity, maintenance_status) values ('$V1', 'TT-1', 'Coaster', 1, 'active'), ('$V2', 'TT-2', 'Van', 14, 'active'), ('$OFF', 'TT-3', 'Van', 14, 'maintenance');
update app_settings set value = value || '{\"days\": [1,2,3,4,5,6,7]}' where key = 'rides';
delete from plan_days where ride_date >= pk_today();
insert into weekly_rides (student_id, weekday, departure_id) select x::uuid, d, '$D1' from unnest(array['$A','$B','$C']) x, generate_series(1, 7) d" | grep ERROR
TOM=$(q "select pk_today() + 1"); DAY=$(q "select pk_today() + 5")
seats() { q "select coalesce(string_agg(coalesce(c.coaster_number, 'none') || '/' || coalesce(t.coaster_number, 'none'), ' ' order by s.student_id), '-') from ride_seats s left join coasters c on c.id = s.coaster_id left join coasters t on t.id = s.sent_coaster_id where ride_time_id = '$D1' and ride_date = '$TOM'"; }
# van <id or null> <comment or null> <students>: one van of the table, as JSON.
van() { local w=null n=null l="" x; [[ $1 != null ]] && w="\"$1\""; [[ $2 != null ]] && n="\"$2\""; shift 2; for x in "$@"; do l="$l,\"$x\""; done; printf '{"van": %s, "note": %s, "students": [%s]}' "$w" "$n" "${l#,}"; }
BOTH="[$(van $V1 Shuttle $A), $(van $V2 null $B $C)]"
SHORT="[$(van $V2 null $A $B), $(van null null $C)]"
NOTRUN="[$(van $OFF null $A)]"; WRONG="[$(van $V1 null $OPS)]"; NONE="[$(van $V1 null)]"
set_vans() { as "$OPS" "select set_vans('$TOM', '$D1', '$1', $2)"; }

echo "--- Tasks"
PLAN=$(as "$OPS" "select save_task(null, 'Exam Session', '$DAY', null)")
check "a new task keeps its date and copies Regular" "$DAY t" "$(q "select next_day || ' ' || ((select count(*) from ride_times where plan_id = '$PLAN') = (select count(*) from ride_times where kind = 'departure' and active and plan_id is null))::text::char from ride_plans where id = '$PLAN'")"
check "it doesn't run yet" "0" "$(q "select count(*) from plan_days where plan_id = '$PLAN'")"
fails "the same name twice" "$(as "$OPS" "select save_task(null, 'exam session', null, null)")" "already a plan"
fails "a date that has passed" "$(as "$OPS" "select save_task(null, 'Old', pk_today() - 1, null)")" "has passed"
check "nothing is left of it" "0" "$(q "select count(*) from ride_plans where name = 'Old'")"
check "a new name and date" "$PLAN" "$(as "$OPS" "select save_task('$PLAN', 'Exams', '$DAY'::date + 1, null)")"
as "$OPS" "select set_plan_days('$DAY', '$DAY'::date + 1, '$PLAN')" >/dev/null
check "published for two days" "2" "$(q "select count(*) from plan_days where plan_id = '$PLAN'")"
check "revoked" "" "$(as "$OPS" "select revoke_task('$PLAN')")"
check "no days left, and the first one is kept to publish again" "0 $DAY" "$(q "select (select count(*) from plan_days where plan_id = '$PLAN') || ' ' || next_day from ride_plans where id = '$PLAN'")"
check "revoking twice changes nothing" "$DAY" "$(as "$OPS" "select revoke_task('$PLAN')" >/dev/null; q "select next_day from ride_plans where id = '$PLAN'")"
q "update ride_plans set next_day = pk_today() - 3 where id = '$PLAN'" >/dev/null
check "one with an old date can still get a new name" "$PLAN" "$(as "$OPS" "select save_task('$PLAN', 'Exams 2', pk_today() - 3, null)")"

echo "--- A departure's vans at once"
check "nobody sees it before it is sent" "0" "$(set_vans "$BOTH" false)"
check "saved, not sent" "TT-1/none TT-2/none TT-2/none" "$(seats)"
check "with its comment" "Shuttle" "$(q "select note from ride_vans where ride_time_id = '$D1' and coaster_id = '$V1'")"
fails "not sent while someone has no van" "$(set_vans "$SHORT" true)" "Not everyone has a van yet: 1"
check "and then nothing of it is kept" "TT-1/none TT-2/none TT-2/none" "$(seats)"
fails "a van that is not running" "$(set_vans "$NOTRUN" false)" "not running"
fails "someone who doesn't ride" "$(set_vans "$WRONG" false)" "just changed their time"
check "sent: each is told" "3" "$(set_vans "$BOTH" true)"
check "all have their van" "TT-1/TT-1 TT-2/TT-2 TT-2/TT-2" "$(seats)"
check "the same again tells nobody" "0" "$(set_vans "$BOTH" true)"
check "a van with nobody in it is fine" "0" "$(set_vans "$NONE" false)"

echo "--- Setups to use again"
ROW="insert into van_setups (name, vans) values ('2 vans', '[{\"van\": \"$V1\"}]')"
check "the office saves one" "" "$(as "$OPS" "$ROW")"
fails "one name, one setup" "$(as "$OPS" "insert into van_setups (name, vans) values (' 2 VANS', '[{}]')")" "van_setups_name"
fails "never without a van" "$(as "$OPS" "insert into van_setups (name, vans) values ('none', '[]')")" "check constraint"
check "changed and read" "3 vans" "$(as "$OPS" "update van_setups set name = '3 vans' where name = '2 vans'; select name from van_setups")"
for p in "$A student" "$ACC accounts"; do
  who=${p%% *}; label=${p#* }
  check "$label sees no setups" "0" "$(as "$who" "select count(*) from van_setups")"
  fails "$label can't add one" "$(as "$who" "insert into van_setups (name, vans) values ('x', '[{}]')")" "row-level security"
  fails "$label can't make a task" "$(as "$who" "select save_task(null, 'x', null, null)")" "Only operations staff"
  fails "$label can't revoke one" "$(as "$who" "select revoke_task('$PLAN')")" "Only operations staff"
  fails "$label can't set vans" "$(as "$who" "select set_vans('$TOM', '$D1', '[]', true)")" "Only operations staff"
done
fails "nobody without a login" "$(q "set role anon; select set_vans('$TOM', '$D1', '[]', true)")" "permission denied"
check "the office removes one" "0" "$(as "$OPS" "delete from van_setups; select count(*) from van_setups")"

echo "--- Undo"
r=$($P -v ON_ERROR_STOP=1 -f supabase/rollback/20270108000000_office_tasks_rollback.sql 2>&1 | grep ERROR); check "the undo runs" "" "$r"
check "the vans stay" "TT-1/TT-1 TT-2/TT-2 TT-2/TT-2" "$(seats)"
r=$($P -v ON_ERROR_STOP=1 -f $M 2>&1 | grep ERROR); check "and it goes on again" "" "$r"
r=$($P -v ON_ERROR_STOP=1 -f $M 2>&1 | grep ERROR); check "twice is safe" "" "$r"

echo; echo "$pass passed, $fail failed"
