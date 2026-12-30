#!/usr/bin/env bash
# Vans, sending, late vans and cancelled departures (20270106000000_vans.sql),
# against the database import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'f1000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
OPS=$(id 1); ACC=$(id 2); A=$(id 11); B=$(id 12); C=$(id 13); LATER=$(id 14); PENDING=$(id 15)
STOP=$(id 21); A1=$(id 31); D1=$(id 41); D2=$(id 42); D3=$(id 43); V1=$(id 51); V2=$(id 52); OFF=$(id 53)
# As postgres the live rules would blank a start date, so they are off while this is put in.
q "set session_replication_role = replica; insert into auth.users select x::uuid from unnest(array['$A','$B','$C','$LATER','$PENDING']) x;
insert into admin_users (id, staff_role) values ('$OPS', 'operations'), ('$ACC', 'accounts');
insert into pickup_points (id, name) values ('$STOP', 'Van test stop');
insert into profiles (id, full_name, status, role, pickup_point_id, fee_start_date) values ('$A', 'Van A', 'active', 'student', '$STOP', null), ('$B', 'Van B', 'active', 'student', '$STOP', null), ('$C', 'Van C', 'active', 'student', '$STOP', null),
  ('$LATER', 'Van Later', 'active', 'student', '$STOP', pk_today() + 30), ('$PENDING', 'Van Pending', 'pending', 'student', '$STOP', null);
insert into ride_times (id, kind, ride_time) values ('$A1', 'arrival', '08:31'), ('$D1', 'departure', '23:51'), ('$D2', 'departure', '23:55'), ('$D3', 'departure', '23:57');
insert into ride_time_stops values ('$A1', '$STOP', '06:41');
insert into coasters (id, coaster_number, vehicle_type, seat_capacity, maintenance_status) values ('$V1', 'VT-1', 'Coaster', 1, 'active'), ('$V2', 'VT-2', 'Van', 14, 'active'), ('$OFF', 'VT-3', 'Van', 14, 'maintenance');
update app_settings set value = value || '{\"arrival_cutoff\": \"23:59\", \"departure_cutoff\": \"23:59\", \"days\": [1,2,3,4,5,6,7]}' where key = 'rides';
insert into weekly_rides (student_id, weekday, arrival_id, stop_id, departure_id) select x::uuid, d, '$A1', '$STOP', '$D1' from unnest(array['$A','$B','$C','$LATER','$PENDING']) x, generate_series(1, 7) d" | grep ERROR
TOM=$(q "select pk_today() + 1"); NEXT=$(q "select pk_today() + 8")
who() { as "$OPS" "select coalesce(string_agg(full_name, ',' order by full_name), '-') from office_riders('$TOM', '$1') where ride_time_id = '$2' and full_name like 'Van %'"; }
said() { q "select count(*) from inbox_messages where kind = '$1' and user_id = '$2'"; }
last() { q "select title from inbox_messages where kind = '$1' and user_id = '$2' order by created_at desc limit 1"; }
van() { as "$1" "select coalesce((select van || ' ' || coalesce(driver, '-') || ' ' || late_minutes from my_vans() where ride_date = '$TOM' and ride_time_id = '$2'), '-')"; }
choose() { as "$OPS" "select choose_van('$TOM', '$D1', array[$1]::uuid[], $2)"; }

echo "--- Who rides"
check "active students who have started, for the departure" "Van A,Van B,Van C" "$(who departure "$D1")"
check "and for the arrival" "Van A,Van B,Van C" "$(who arrival "$A1")"
as "$C" "select save_ride('$TOM', false, '$A1', '$STOP', null)" >/dev/null
check "no ride home that day: not on the list" "Van A,Van B" "$(who departure "$D1")"
q "insert into holidays (date, reason) values ('$TOM', 'Van test')"; check "nobody on a holiday" "-" "$(who departure "$D1")"; q "delete from holidays where date = '$TOM'"
for f in "office_riders('$TOM', 'departure')" "choose_van('$TOM', '$D1', array['$A']::uuid[], '$V1')" "send_vans('$TOM', '$D1')" "set_van_late('$TOM', '$D1', '$V1', 10)" "set_van_road('$TOM', '$D1', '$V1', 'x')" "cancel_departure('$TOM', '$D1', '$D2')" "save_van(null, 'X', 'Van', 5, null, null, true)"; do
  for p in "$A student" "$ACC accounts"; do r=$(as "${p%% *}" "select $f"); [[ "$r" == *ERROR* ]] && r="refused"; check "${p#* } can't use ${f%%(*}" "refused" "$r"; done
done
fails "a student can't list riders the short way" "$(as "$A" "select * from rides_on('$TOM')")" "permission denied"
fails "or write a seat" "$(as "$A" "insert into ride_seats values ('$TOM', '$D1', '$A', '$V1', '$V1')")" "permission denied"

echo "--- Vans"
check "a new van with its driver" "VT-9 Coaster 26 Test Driver" "$(as "$OPS" "select save_van(null, ' VT-9 ', 'Coaster', 26, 'Test Driver', '0300', true)" >/dev/null; q "select coaster_number || ' ' || vehicle_type || ' ' || seat_capacity || ' ' || name from coasters join van_drivers on coaster_id = id where coaster_number = 'VT-9'")"
fails "not the same number twice" "$(as "$OPS" "select save_van(null, 'vt-9', 'Van', 5, null, null, true)")" "already on the list"
fails "seats are needed" "$(as "$OPS" "select save_van(null, 'VT-10', 'Van', 0, null, null, true)")" "number and its seats"
as "$OPS" "select save_van('$V1', 'VT-1', 'Coaster', 1, 'Driver One', '0300', true)" >/dev/null
check "a student can't read the drivers' list" "0" "$(as "$A" "select count(*) from van_drivers")"

echo "--- Choose, then send"
fails "a van in the workshop" "$(choose "'$A'" "'$OFF'")" "not running"
fails "someone who isn't on that ride" "$(choose "'$C'" "'$V1'")" "just changed their time"
check "one student in a van" "" "$(choose "'$A'" "'$V1'")"
fails "not sent while someone has none" "$(as "$OPS" "select send_vans('$TOM', '$D1')")" "1 left"
check "more than its seats is the office's choice" "" "$(choose "'$B'" "'$V1'")"
check "the student sees nothing before it is sent" "-" "$(van "$A" "$D1")"
check "sent to both" "2" "$(as "$OPS" "select send_vans('$TOM', '$D1')")"
check "now the student sees van and driver" "VT-1 Driver One 0" "$(van "$A" "$D1")"
check "only their own" "1" "$(as "$A" "select count(*) from my_vans()")"
check "someone not going sees none" "-" "$(van "$C" "$D1")"
check "one alert" "1 Your van: VT-1" "$(said van "$A") $(last van "$A")"
check "sending again tells nobody twice" "0" "$(as "$OPS" "select send_vans('$TOM', '$D1')")"
choose "'$B'" "'$V2'" >/dev/null
check "a change isn't seen before it is sent" "VT-1 Driver One 0" "$(van "$B" "$D1")"
check "then only the changed one is told" "1" "$(as "$OPS" "select send_vans('$TOM', '$D1')")"
check "with the new van" "Your van changed: VT-2" "$(last van "$B")"
check "the other one isn't" "1" "$(said van "$A")"

echo "--- Late"
check "late: those in that van" "1" "$(as "$OPS" "select set_van_late('$TOM', '$D1', '$V1', 10)")"
check "the student sees it" "VT-1 Driver One 10" "$(van "$A" "$D1")"
check "the other van's students don't" "0" "$(said van_late "$B")"
check "the same again tells nobody" "0" "$(as "$OPS" "select set_van_late('$TOM', '$D1', '$V1', 10)")"
as "$OPS" "select set_van_road('$TOM', '$D1', '$V1', 'Margalla')" >/dev/null
check "the road keeps the delay" "Margalla 10" "$(as "$A" "select road || ' ' || late_minutes from my_vans()")"

echo "--- A student changes their time"
as "$B" "select save_ride('$TOM', false, '$A1', '$STOP', '$D2')" >/dev/null
check "the old van is gone from their page" "-" "$(van "$B" "$D1")"
check "they are on the other list" "Van B" "$(who departure "$D2")"
check "and off the first" "Van A" "$(who departure "$D1")"

echo "--- Own closing time"
q "update ride_times set closes_at = '00:00' where id = '$D3'"
TODAY=$(q "select pk_today()")
q "insert into day_rides (student_id, ride_date, arrival_id, stop_id, departure_id) values ('$A', '$TODAY', null, null, '$D1')"
fails "a time that has closed can't be picked" "$(as "$A" "select save_ride('$TODAY', false, null, null, '$D3')")" "change this departure has passed"
check "one that hasn't can" "" "$(as "$A" "select save_ride('$TODAY', false, null, null, '$D2')")"
fails "an arrival has no own closing time" "$(q "update ride_times set closes_at = '05:00' where id = '$A1'")" "ride_times_closes_before"
fails "it can't close after it leaves" "$(q "update ride_times set closes_at = '23:58' where id = '$D3'")" "ride_times_closes_before"

echo "--- Cancelled"
fails "not to itself" "$(as "$OPS" "select cancel_departure('$TOM', '$D1', '$D1')")" "Choose another departure"
fails "not to an arrival" "$(as "$OPS" "select cancel_departure('$TOM', '$D1', '$A1')")" "Choose another departure"
fails "not in the past" "$(as "$OPS" "select cancel_departure(pk_today() - 1, '$D1', '$D2')")" "has passed"
check "one student is moved" "1" "$(as "$OPS" "select cancel_departure('$TOM', '$D1', '$D2')")"
check "nobody left on it" "-" "$(who departure "$D1")"
check "they are on the next one" "Van A,Van B" "$(who departure "$D2")"
check "and are told" "You now go home at 11:55 PM" "$(last ride_moved "$A")"
check "the old van is gone" "-" "$(van "$A" "$D1")"
fails "nobody is moved to a cancelled one" "$(as "$OPS" "select cancel_departure('$TOM', '$D2', '$D1')")" "Choose another departure"
check "cancelling the next one moves both" "2" "$(as "$OPS" "select cancel_departure('$TOM', '$D2', '$D3')")"
check "all on the last one" "Van A,Van B" "$(who departure "$D3")"
check "the week after is as usual" "3" "$(as "$OPS" "select count(*) from office_riders('$NEXT', 'departure') where ride_time_id = '$D1' and full_name like 'Van %'")"
check "a student sees that it is cancelled" "2" "$(as "$A" "select count(*) from cancelled_rides where ride_date = '$TOM'")"

echo "--- Each university its own time"
P1=$(id 61); P2=$(id 62); P3=$(id 63); DAY=$(q "select pk_today() + 15"); DAY2=$(q "select pk_today() + 16")
q "set session_replication_role = replica; insert into auth.users select x::uuid from unnest(array['$P1','$P2','$P3']) x;
insert into profiles (id, full_name, status, role, gender, institution, pickup_point_id) values ('$P1', 'Uni F8', 'active', 'student', 'male', 'F8 test', '$STOP'), ('$P2', 'Uni NDU', 'active', 'student', 'female', 'NDU test', '$STOP'), ('$P3', 'Uni None', 'active', 'student', null, null, '$STOP')" | grep ERROR
UNIS='[{"name": "NDU test", "at": "20:10"}, {"name": "F8 test", "at": "20:00"}]'
dep() { as "$OPS" "select save_departure($1, $2, $3, '$4', '$5')"; }
E1=$(dep null null null 19:00 "$UNIS")
check "it leaves first at the earliest one" "20:00:00 2" "$(q "select ride_time || ' ' || (select count(*) from departure_universities where ride_time_id = '$E1') from ride_times where id = '$E1'")"
fails "a student can't make one" "$(as "$P1" "select save_departure(null, null, '20:30', '19:00', '[]')")" "Only operations staff"
fails "accounts can't either" "$(as "$ACC" "select save_departure(null, null, '20:30', '19:00', '[]')")" "Only operations staff"
fails "every university needs its time" "$(dep null null null 19:00 '[{"name": "F8 test"}]')" "Set every time"
fails "it closes before the first one" "$(dep null null null 20:05 "$UNIS")" "close before"
fails "not twice at one time for a university" "$(dep null null null 19:00 '[{"name": "NDU test", "at": "20:10"}]')" "NDU test already has a departure at 8:10 PM"
fails "nor for everyone at that time" "$(dep null null "'20:00'" 19:00 '[]')" "already has a departure at 8:00 PM"
E2=$(dep null null null 19:00 '[{"name": "Other test", "at": "20:00"}]')
check "another university may have the same time" "36" "${#E2}"
wk() { as "$1" "select save_ride_week((select jsonb_agg(jsonb_build_object('day', d, 'arrival', null, 'stop', null, 'departure', '$2')) from generate_series(1, 7) d))"; }
check "F8 picks it" "" "$(wk "$P1" "$E1")"; check "NDU too" "" "$(wk "$P2" "$E1")"
fails "a university that isn't on it can't" "$(wk "$P1" "$E2")" "no longer available"
fails "nor someone without a university" "$(wk "$P3" "$E1")" "no longer available"
fails "not for one day either" "$(as "$P1" "select save_ride('$DAY', false, null, null, '$E2')")" "no longer available"
check "the office sees who is male and female" "Uni F8 male,Uni NDU female" "$(as "$OPS" "select string_agg(full_name || ' ' || gender, ',' order by full_name) from office_riders('$DAY', 'departure') where ride_time_id = '$E1'")"
q "delete from inbox_messages" >/dev/null
dep "'$E1'" null null 19:00 '[{"name": "NDU test", "at": "20:20"}, {"name": "F8 test", "at": "20:00"}]' >/dev/null
check "only the one whose time moved is told" "0 1" "$(said times_changed "$P1") $(said times_changed "$P2")"
q "delete from inbox_messages" >/dev/null
dep "'$E1'" null null 19:00 '[{"name": "NDU test", "at": "20:20"}, {"name": "F8 test", "at": "19:50"}]' >/dev/null
check "also when it is the first one" "1 0" "$(said times_changed "$P1") $(said times_changed "$P2")"
q "delete from inbox_messages; update ride_times set active = false where id = '$E2'; update ride_times set active = true where id = '$E2'" >/dev/null
as "$OPS" "select choose_van('$TOM', '$E1', array['$P1', '$P2']::uuid[], '$V2')" >/dev/null

echo "--- Notes"
check "a note for the van" "" "$(as "$OPS" "select set_van_note('$TOM', '$E1', '$V2', ' Gate 2 ')")"
check "sent with the van" "2" "$(as "$OPS" "select send_vans('$TOM', '$E1')")"
check "in the alert, with the student's own time" "t" "$(q "select body like '%, 8:20 PM departure. Gate 2' from inbox_messages where user_id = '$P2' and kind = 'van'")"
check "and in the app" "Gate 2" "$(as "$P1" "select note from my_vans() where ride_date = '$TOM'")"
as "$OPS" "select set_van_note('$TOM', '$E1', '$V2', 'Gate 3')" >/dev/null
check "a new note isn't seen before it is sent" "Gate 2" "$(as "$P1" "select note from my_vans() where ride_date = '$TOM'")"
check "then both are told" "2 Note about your van: VT-2" "$(as "$OPS" "select send_vans('$TOM', '$E1')") $(last van "$P1")"
check "nobody twice" "0" "$(as "$OPS" "select send_vans('$TOM', '$E1')")"
as "$OPS" "select set_van_note('$TOM', '$E1', '$V2', '')" >/dev/null
check "taking it away tells nobody" "0" "$(as "$OPS" "select send_vans('$TOM', '$E1')")"
check "and it is gone" "" "$(as "$P1" "select note from my_vans() where ride_date = '$TOM'")"

echo "--- Same vans as last time"
as "$OPS" "select set_van_road('$TOM', '$E1', '$V2', 'Margalla')" >/dev/null
same() { as "$OPS" "select same_vans('$1', '$2')"; }
vanof() { q "select coalesce(string_agg(coaster_number, ',' order by s.student_id), '-') from ride_seats s join coasters c on c.id = s.coaster_id where ride_date = '$1' and ride_time_id = '$2'"; }
fails "a student can't" "$(as "$P1" "select same_vans('$DAY', '$E1')")" "Only operations staff"
check "a departure that never had vans" '{"off": [], "date": null, "filled": 0}' "$(same "$DAY" "$E2")"
check "it fills in both" "2" "$(as "$OPS" "select same_vans('$DAY', '$E1') ->> 'filled'")"
check "with last time's van" "VT-2,VT-2" "$(vanof "$DAY" "$E1")"
check "and its road" "Margalla" "$(q "select road from ride_vans where ride_date = '$DAY' and ride_time_id = '$E1'")"
check "nothing is sent" "0" "$(q "select count(*) from ride_seats where ride_date = '$DAY' and sent_coaster_id is not null")"
check "again changes nothing" "0" "$(as "$OPS" "select same_vans('$DAY', '$E1') ->> 'filled'")"
q "delete from ride_seats where ride_date = '$DAY'" >/dev/null
as "$OPS" "select choose_van('$DAY', '$E1', array['$P1']::uuid[], '$V1')" >/dev/null
same "$DAY" "$E1" >/dev/null; check "what the office chose stays" "VT-1,VT-2" "$(vanof "$DAY" "$E1")"
q "delete from ride_seats where ride_date = '$DAY'; update coasters set maintenance_status = 'maintenance' where id = '$V2'" >/dev/null
check "a van in the workshop is named, not used" '["VT-2"] 0' "$(as "$OPS" "select (x -> 'off')::text || ' ' || (x ->> 'filled') from same_vans('$DAY', '$E1') x")"
q "update coasters set maintenance_status = 'active' where id = '$V2'; insert into ride_times (id, kind, ride_time) values ('$(id 71)', 'departure', '21:00'); insert into day_rides (student_id, ride_date, departure_id) values ('$B', '$DAY', '$(id 71)') on conflict (student_id, ride_date) do update set departure_id = excluded.departure_id" >/dev/null
as "$OPS" "select choose_van('$DAY', '$(id 71)', array['$B']::uuid[], '$V2')" >/dev/null
check "nor one that is out an hour later" "0" "$(as "$OPS" "select same_vans('$DAY', '$E1') ->> 'filled'")"
q "delete from ride_seats where ride_date = '$DAY'; delete from day_rides where ride_date = '$DAY'" >/dev/null

echo "--- Plans"
fails "a student can't make a plan" "$(as "$P1" "select save_plan(null, 'X', null)")" "Only operations staff"
EXAM=$(as "$OPS" "select save_plan(null, ' Exam ', null)")
check "a copy of the regular departures" "t" "$(q "select (select count(*) from ride_times where plan_id = '$EXAM') = (select count(*) from ride_times where plan_id is null and active and kind = 'departure')")"
X1=$(q "select id from ride_times where plan_id = '$EXAM' and copied_from = '$E1'")
check "with each university's time" "2" "$(q "select count(*) from departure_universities where ride_time_id = '$X1'")"
fails "not the same name twice" "$(as "$OPS" "select save_plan(null, 'exam', null)")" "already a plan called"
fails "nor Regular" "$(as "$OPS" "select save_plan(null, 'regular', null)")" "already a plan called"
COPY=$(as "$OPS" "select save_plan(null, 'Exam 2', '$EXAM')")
check "a copy of a copy is still the same ride" "1" "$(q "select count(*) from ride_times where plan_id = '$COPY' and copied_from = '$E1'")"
q "delete from inbox_messages" >/dev/null
fails "not in the past" "$(as "$OPS" "select set_plan_days(pk_today() - 1, pk_today(), '$EXAM')")" "from today"
check "two exam days: how many have to pick" "t" "$(as "$OPS" "select set_plan_days('$DAY', '$DAY2', '$EXAM') >= 2")"
check "one alert each, not one a day" "1 Choose your time home" "$(said times_changed "$P1") $(last times_changed "$P1")"
check "the same again tells nobody" "0" "$(as "$OPS" "select set_plan_days('$DAY', '$DAY2', '$EXAM')")"
check "they aren't on the regular departure that day" "0" "$(as "$OPS" "select count(*) from office_riders('$DAY', 'departure') where full_name like 'Uni %'")"
check "the office sees how many still have to" "t" "$(as "$OPS" "select office_unpicked('$DAY') >= 2")"
fails "the regular one can't be picked" "$(as "$P1" "select save_ride('$DAY', false, null, null, '$E1')" ; as "$P1" "select save_ride('$DAY', false, '$A1', '$STOP', '$D2')")" "no longer available"
check "one of the plan can" "" "$(as "$P1" "select save_ride('$DAY', false, null, null, '$X1')")"
check "now they are on it" "Uni F8" "$(as "$OPS" "select string_agg(full_name, ',') from office_riders('$DAY', 'departure') where ride_time_id = '$X1'")"
fails "the usual week can't use it" "$(wk "$P1" "$X1")" "no longer available"
check "the same vans as the one it was copied from" "VT-2" "$(same "$DAY" "$X1" >/dev/null; vanof "$DAY" "$X1")"
check "an arrival can change while the departure waits" "" "$(as "$P2" "select save_ride('$DAY', false, '$A1', '$STOP', '$E1')")"
check "they still have to pick" "t" "$(q "select unpicked from rides_on('$DAY') where student_id = '$P2'")"
as "$P1" "select save_ride('$NEXT', true, null, null, '$E1')" >/dev/null
check "a new usual week keeps what they picked for the exam" "Uni F8" "$(as "$OPS" "select string_agg(full_name, ',') from office_riders('$DAY', 'departure') where ride_time_id = '$X1'")"
fails "a plan in use can't be removed" "$(as "$OPS" "select remove_plan('$EXAM')")" "still used"
q "delete from inbox_messages" >/dev/null
check "back to regular: nobody has to pick" "0" "$(as "$OPS" "select set_plan_days('$DAY', '$DAY2', null)")"
check "the usual time counts again" "Uni F8,Uni NDU" "$(as "$OPS" "select string_agg(full_name, ',' order by full_name) from office_riders('$DAY', 'departure') where ride_time_id = '$E1'")"
check "and they are told" "Your usual time home is back" "$(last times_changed "$P1")"
check "then it can be removed" "" "$(as "$OPS" "select remove_plan('$EXAM')")"
fails "and not used any more" "$(as "$OPS" "select set_plan_days('$DAY', '$DAY', '$EXAM')")" "Add a departure"
fails "a student can't change a sector" "$(as "$P1" "insert into uni_sectors (name) values ('S')")" "row-level security"
check "the office can" "" "$(as "$OPS" "insert into uni_sectors (name, universities) values ('S', array['F8 test'])")"

echo "--- The owner adds universities"
fails "a student can't" "$(as "$P1" "select add_university('Uni X', 9000)")" "Only operations staff"
fails "accounts can't" "$(as "$ACC" "select add_university('Uni X', 9000)")" "Only operations staff"
fails "accounts can't take one off" "$(as "$ACC" "select show_university('Uni X', false)")" "Only operations staff"
fails "it needs a fee" "$(as "$OPS" "select add_university('Uni X', null)")" "monthly fee"
fails "and a name" "$(as "$OPS" "select add_university(' ', 9000)")" "name"
check "added" "" "$(as "$OPS" "select add_university(' Uni  X ', 9000)")"
check "on the sign-up form, with its fee" "Uni X true 9000" "$(q "select g.university || ' ' || g.active || ' ' || r.price from departure_groups g join routes r on r.name = g.university where g.university = 'Uni X'")"
fails "not twice" "$(as "$OPS" "select add_university('uni x', 9000)")" "already on the list"
as "$OPS" "insert into uni_sectors (name, universities) values ('S2', array['Uni X', 'F8 test'])" >/dev/null
check "one nobody used goes away, with its fee" "t 0 0" "$(as "$OPS" "select show_university('Uni X', false)") $(q "select (select count(*) from departure_groups where university = 'Uni X') || ' ' || (select count(*) from routes where name = 'Uni X')")"
check "also from its sector" "{\"F8 test\"}" "$(q "select universities from uni_sectors where name = 'S2'")"
as "$OPS" "select add_university('Uni X', 9000)" >/dev/null; q "update profiles set institution = 'Uni X' where id = '$P3'" >/dev/null
check "one with a student only leaves the form" "f false 1" "$(as "$OPS" "select show_university('Uni X', false)") $(q "select (select active from departure_groups where university = 'Uni X') || ' ' || (select count(*) from routes where name = 'Uni X')")"
fails "adding it again says so" "$(as "$OPS" "select add_university('Uni X', 9000)")" "already on the list"
check "and can come back" "true" "$(as "$OPS" "select show_university('Uni X', true)" >/dev/null; q "select active::text from departure_groups where university = 'Uni X'")"

echo "--- The owner sets arrivals and stops"
arr() { as "$OPS" "select save_arrival($1, $2, '$3')"; }
stops='[{"name": "Rose Hall", "area": "Hassan Abdal", "at": "05:10"}, {"name": " Bilal  Masjid", "area": "Wah test", "at": "05:30"}]'
fails "a student can't" "$(as "$P1" "select save_arrival(null, '06:00', '$stops')")" "Only operations staff"
fails "accounts can't" "$(as "$ACC" "select save_arrival(null, '06:00', '$stops')")" "Only operations staff"
fails "it needs stops" "$(arr null "'06:00'" '[]')" "at least one stop"
fails "and a time for each" "$(arr null "'06:00'" '[{"name": "Rose Hall"}]')" "Set the time for Rose Hall"
fails "before it gets there" "$(arr null "'06:00'" '[{"name": "Rose Hall", "at": "06:10"}]')" "must be before"
fails "no stop twice" "$(arr null "'06:00'" '[{"name": "Rose Hall", "at": "05:10"}, {"name": "rose hall", "at": "05:20"}]')" "on the list twice"
AR=$(arr null "'06:00'" "$stops")
check "saved with its stops" "Bilal Masjid|Wah test|05:30:00,Rose Hall|Hassan Abdal|05:10:00" "$(q "select string_agg(name || '|' || area || '|' || stop_time, ',' order by name) from ride_time_stops join pickup_points on id = stop_id where ride_time_id = '$AR'")"
fails "not two at one time" "$(arr null "'06:00'" "$stops")" "already an arrival at 6:00 AM"
AR2=$(arr null "'07:00'" '[{"name": "rose hall", "area": "hassan abdal", "at": "06:10"}]')
check "the same stop is used again, not doubled" "1" "$(q "select count(*) from pickup_points where lower(name) = 'rose hall'")"
ROSE=$(q "select id from pickup_points where lower(name) = 'rose hall'"); BIL=$(q "select id from pickup_points where name = 'Bilal Masjid'")
q "insert into pickup_points (id, name, route_id) values ('$(id 81)', 'Old stop', gen_random_uuid())" >/dev/null
check "someone who is signing up" "" "$(q "set session_replication_role = replica; update profiles set status = 'payment_pending', requested_route_id = (select id from routes limit 1), route_id = null, pickup_point_id = null where id = '$P3'")"
check "it suits any university" "" "$(q "update profiles set pickup_point_id = '$ROSE' where id = '$P3'")$(q "select 1 from profiles where id = '$P3' and pickup_point_id is distinct from '$ROSE'")"
fails "one of another university doesn't" "$(q "update profiles set pickup_point_id = '$(id 81)' where id = '$P3'")" "not on the selected route"
q "set session_replication_role = replica; update profiles set status = 'active' where id = '$P3'; delete from inbox_messages" >/dev/null
wka() { as "$1" "select save_ride_week((select jsonb_agg(jsonb_build_object('day', d, 'arrival', '$AR', 'stop', '$2', 'departure', null)) from generate_series(1, 7) d))"; }
check "students pick it" "" "$(wka "$P1" "$ROSE")$(wka "$P2" "$BIL")"
check "with its area for the vans" "Uni F8 hassan abdal,Uni NDU Wah test" "$(as "$OPS" "select string_agg(full_name || ' ' || area, ',' order by full_name) from office_riders('$DAY2', 'arrival') where ride_time_id = '$AR'")"
q "delete from inbox_messages" >/dev/null
arr "'$AR'" "'06:00'" "[{\"id\": \"$ROSE\", \"name\": \"Rose Marriage Hall\", \"area\": \"Hassan Abdal\", \"at\": \"05:10\"}, {\"id\": \"$BIL\", \"name\": \"Bilal Masjid\", \"area\": \"Wah test\", \"at\": \"05:35\"}]" >/dev/null
check "only who gets on there is told" "0 1" "$(said times_changed "$P1") $(said times_changed "$P2")"
check "a new name counts everywhere" "Rose Marriage Hall" "$(q "select name from ride_time_stops join pickup_points on id = stop_id where ride_time_id = '$AR2'")"
check "students choose only from stops with an arrival" "false true" "$(q "select (select active::text from pickup_points where name = 'Old stop') || ' ' || (select active from pickup_points where id = '$ROSE')")"
q "delete from inbox_messages" >/dev/null
arr "'$AR'" "'06:00'" "[{\"id\": \"$BIL\", \"name\": \"Bilal Masjid\", \"area\": \"Wah test\", \"at\": \"05:35\"}]" >/dev/null
check "a stop taken off: they are told" "1 0" "$(said times_changed "$P1") $(said times_changed "$P2")"
check "removed" "" "$(as "$OPS" "select remove_arrival('$AR')")"
check "its last stop is no longer offered, the shared one is" "false true" "$(q "select (select active::text from pickup_points where id = '$BIL') || ' ' || (select active from pickup_points where id = '$ROSE')")"
check "the time is free again" "36" "$(x=$(arr null "'06:00'" "$stops"); echo ${#x})"
fails "a student can't move the deadline" "$(as "$P1" "select set_arrival_cutoff('18:00')")" "Only operations staff"
check "the owner can, and only that" "18:00 23:59" "$(as "$OPS" "select set_arrival_cutoff('18:00')" >/dev/null; q "select value ->> 'arrival_cutoff' || ' ' || (value ->> 'departure_cutoff') from app_settings where key = 'rides'")"

echo "--- Undo"
r=$($P -v ON_ERROR_STOP=1 -f supabase/rollback/20270106000000_vans_rollback.sql 2>&1 | grep ERROR); check "the undo runs" "" "$r"
check "students can still save" "" "$(as "$A" "select save_ride('$NEXT', false, '$A1', '$STOP', '$D2')")"
r=$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20270106000000_vans.sql 2>&1 | grep ERROR); check "and it goes on again" "" "$r"
r=$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20270106000000_vans.sql 2>&1 | grep ERROR); check "twice is safe" "" "$r"

echo; echo "$pass passed, $fail failed"
