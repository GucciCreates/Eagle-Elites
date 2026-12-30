#!/usr/bin/env bash
# The student dashboard's rides and receipts (20270101000000_student_rides.sql),
# against the database import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'e0000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
S=$(id 1); OTHER=$(id 2); NEW=$(id 3); HOME1=$(id 11); LALA=$(id 12)
A1=$(id 21); A2=$(id 22); D1=$(id 31); D2=$(id 32); OLD=$(id 33)
q "insert into profiles (id, full_name, status, role) values ('$S', 'Rider One', 'active', 'student'), ('$OTHER', 'Rider Two', 'active', 'student'), ('$NEW', 'Rider New', 'pending', 'student');
insert into pickup_points (id, name) values ('$HOME1', 'Test home stop'), ('$LALA', 'Test other stop');
insert into ride_times (id, kind, ride_time, active) values ('$A1', 'arrival', '08:30', true), ('$A2', 'arrival', '10:30', true), ('$D1', 'departure', '23:58', true), ('$D2', 'departure', '23:59', true), ('$OLD', 'departure', '12:00', false);
insert into ride_time_stops values ('$A1', '$HOME1', '06:40'), ('$A1', '$LALA', '06:50'), ('$A2', '$LALA', '08:50');"
# Open: closes at 11:59 PM. Closed: closed at midnight.
cutoffs() { q "update app_settings set value = value || '{\"arrival_cutoff\": \"$1\", \"departure_cutoff\": \"$2\", \"days\": [1,2,3,4,5,6,7]}' where key = 'rides'"; }
TOM=$(q "select pk_today() + 1"); TODAY=$(q "select pk_today()"); NEXT=$(q "select pk_today() + 8"); LATER=$(q "select pk_today() + 15"); WD=$(q "select extract(isodow from pk_today() + 1)::int"); WD0=$(q "select extract(isodow from pk_today())::int")
arg() { [[ "$1" == - ]] && echo null || echo "'$1'"; }
save() { as "$S" "select save_ride('$1', $2, $(arg "$3"), $(arg "$4"), $(arg "$5"))"; }
name() { q "select coalesce((select to_char(ride_time, 'HH24:MI') from ride_times where id = nullif('$1', '')::uuid), '-')"; }
# What counts on a date: that day's own row, or the usual one.
on() { local r; r=$(q "select coalesce(arrival_id::text, '') || '|' || coalesce(stop_id::text, '') || '|' || coalesce(departure_id::text, '') from (select *, 0 o from (select arrival_id, stop_id, departure_id from day_rides where student_id = '$S' and ride_date = '$1') a union all select *, 1 from (select arrival_id, stop_id, departure_id from weekly_rides where student_id = '$S' and weekday = extract(isodow from '$1'::date)) b order by o limit 1) z")
  IFS='|' read -r a s d <<<"$r"; echo "$(name "$a") $([[ "$s" == "$HOME1" ]] && echo home || { [[ "$s" == "$LALA" ]] && echo lala || echo -; }) $(name "$d")"; }
week() { local days=""; for i in 1 2 3 4 5 6 7; do days+="{\"day\":$i,\"arrival\":\"$A1\",\"stop\":\"$HOME1\",\"departure\":\"$D1\"},"; done; as "${1:-$S}" "select save_ride_week('[${days%,}]')"; }

echo "--- Who may do what"
cutoffs 23:59 23:59
fails "signed out can't read the times" "$(q "set role anon; select * from ride_times")" "permission denied"
fails "signed out can't save" "$(q "set role anon; select save_ride('$TOM', false, null, null, null)")" "permission denied"
fails "not approved yet can't choose" "$(week "$NEW")" "once the office approves you"
check "a student reads the times" "5" "$(as "$S" "select count(*) from ride_times")"
fails "but can't add one" "$(as "$S" "insert into ride_times (kind, ride_time) values ('arrival', '09:00')")" "row-level security"
fails "or write a ride past the deadline checks" "$(as "$S" "insert into day_rides (student_id, ride_date) values ('$S', '$TOM')")" "row-level security"
for f in "ride_closes_at('arrival', '$TOM')" "check_ride_choice(null, null, null)" "set_weekly_ride('$OTHER', 1, null, null, null, null)"; do fails "or call ${f%%(*}" "$(as "$S" "select $f")" "permission denied"; done

echo "--- The usual week"
check "saves the week" "" "$(week)"
check "seven days" "7" "$(q "select count(*) from weekly_rides where student_id = '$S'")"
check "tomorrow is the usual ride" "08:30 home 23:58" "$(on "$TOM")"
check "another student can't see it" "0" "$(as "$OTHER" "select count(*) from weekly_rides")"
check "the student can" "7" "$(as "$S" "select count(*) from weekly_rides")"

echo "--- One day, or every week"
check "only that day" "" "$(save "$TOM" false "$A2" "$LALA" "$D2")"
check "that day changed" "10:30 lala 23:59" "$(on "$TOM")"
check "the next week didn't" "08:30 home 23:58" "$(on "$NEXT")"
save "$TOM" false "$A1" "$HOME1" "$D1" >/dev/null
check "back to usual leaves no extra row" "0" "$(q "select count(*) from day_rides where student_id = '$S' and ride_date = '$TOM'")"
save "$NEXT" false - - - >/dev/null; save "$LATER" false "$A2" "$LALA" "$D1" >/dev/null
check "every week" "" "$(save "$TOM" true "$A1" "$LALA" "$D2")"
check "tomorrow follows" "08:30 lala 23:59" "$(on "$TOM")"
check "a day off stays a day off" "- - -" "$(on "$NEXT")"
check "a day with other times follows" "08:30 lala 23:59" "$(on "$LATER")"
save "$NEXT" true "$A1" "$HOME1" "$D1" >/dev/null
check "unless it is the day being changed" "08:30 home 23:58" "$(on "$NEXT")"

echo "--- Only what the office set"
fails "a stop the arrival doesn't have" "$(save "$TOM" false "$A2" "$HOME1" "$D1")" "does not stop there"
fails "an arrival without a stop" "$(save "$TOM" false "$A1" - "$D1")" "does not stop there"
fails "a hidden departure" "$(save "$TOM" false "$A1" "$HOME1" "$OLD")" "no longer available"
fails "a departure as an arrival" "$(save "$TOM" false "$D1" "$HOME1" "$D1")" "no longer available"
fails "yesterday" "$(save "$(q "select pk_today() - 1")" false - - -)" "Choose a day"
fails "too far ahead" "$(save "$(q "select pk_today() + 121")" false - - -)" "Choose a day"
q "insert into holidays (date, reason) values ('$LATER', 'Test')"
check "a student sees the holidays" "1" "$(as "$S" "select count(*) from holidays where date = '$LATER'")"
fails "a holiday" "$(save "$LATER" false - - -)" "no rides on that day"
q "delete from holidays where date = '$LATER'; update app_settings set value = value || jsonb_build_object('days', (select jsonb_agg(d) from generate_series(1, 7) d where d <> $WD)) where key = 'rides'"
fails "a weekday without rides" "$(save "$TOM" false - - -)" "no rides on that day"
fails "deleting a time someone uses" "$(q "delete from ride_times where id = '$A1'")" "violates"

echo "--- After the deadline"
cutoffs 00:00 23:59
fails "tomorrow's arrival is closed" "$(save "$TOM" false "$A2" "$LALA" "$D1")" "change this arrival has passed"
fails "so is its stop" "$(save "$TOM" false "$A1" "$LALA" "$D1")" "change this arrival has passed"
check "its departure is still open" "" "$(save "$TOM" false "$A1" "$HOME1" "$D2")"
check "and changed" "08:30 home 23:59" "$(on "$TOM")"
save "$TOM" true "$A2" "$LALA" "$D2" >/dev/null
check "every week leaves the closed arrival" "08:30 home 23:59" "$(on "$TOM")"
check "and changes the weeks after" "10:30 lala 23:59" "$(on "$NEXT")"
check "not coming still works" "" "$(save "$TOM" false - - "$D2")"
check "and is saved" "- - 23:59" "$(on "$TOM")"
fails "coming back doesn't" "$(save "$TOM" false "$A1" "$HOME1" "$D2")" "change this arrival has passed"
cutoffs 23:59 00:00
check "today's arrival had closed before the first save" "- - 23:58" "$(on "$TODAY")"
fails "today's departure is closed" "$(save "$TODAY" false - - "$D2")" "change this departure has passed"
q "update ride_times set ride_time = '00:00' where id = '$D1'"
fails "and can't be dropped once it has left" "$(save "$TODAY" false - - -)" "change this departure has passed"
cutoffs 00:00 00:00
q "delete from weekly_rides where student_id = '$S'; delete from day_rides where student_id = '$S'"
week >/dev/null
check "a first week saved late doesn't count for tomorrow's closed arrival" "- - 00:00" "$(on "$TOM")"
check "but does the week after" "08:30 home 00:00" "$(on "$NEXT")"
q "update app_settings set value = value || '{\"arrival_cutoff\": \"soon\"}' where key = 'rides'"
check "a broken setting falls back to 5:00 PM" "17:00" "$(q "select to_char(ride_closes_at('arrival', '$TOM') at time zone 'Asia/Karachi', 'HH24:MI')")"

echo "--- Receipts"
send() { as "$S" "insert into fee_receipts (student_id, fee_month, amount_pkr, method, paid_to, paid_on, transaction_id, proof_path) values ('$S', date_trunc('month', pk_today())::date, 14000, $1)"; }
fails "online with nothing to show" "$(send "'online', null, pk_today(), null, null")" "fee_receipts_how_paid"
fails "someone else's picture" "$(send "'online', null, pk_today(), null, '$OTHER/fee.jpg'")" "row-level security"
check "online with only a picture" "" "$(send "'online', null, pk_today(), null, '$S/fee.jpg'")"
q "delete from fee_receipts where student_id = '$S'"
fails "cash without a name" "$(send "'cash', null, pk_today(), null, null")" "fee_receipts_how_paid"
check "cash to a person" "" "$(send "'cash', 'Hammad', pk_today(), null, null")"

echo; echo "$pass passed, $fail failed"
