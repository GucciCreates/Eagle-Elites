#!/usr/bin/env bash
# Phone alerts (20270103000000_phone_alerts.sql), against the database
# import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'c0000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
A=$(id 1); B=$(id 2); C=$(id 3)
PHONE="phone-one-0123456789abcdef"
count() { q "select count(*) from inbox_messages where kind = '$1' and user_id = '$2'"; }
said() { q "select title || ' | ' || body || ' | ' || url from inbox_messages where kind = '$1' and user_id = '$2' order by created_at desc, id limit 1"; }
clear_queue() { q "delete from inbox_messages where user_id in ('$A', '$B', '$C')"; }
q "insert into auth.users values ('$A'), ('$B'), ('$C');
insert into profiles (id, full_name, status, role) values ('$A', 'Alert One', 'active', 'student'), ('$B', 'Alert Two', 'active', 'student'), ('$C', 'Alert Three', 'pending', 'student')" | grep ERROR

echo "--- Which phones"
fails "signed out can't add a phone" "$(q "set role anon; select save_app_phone('$PHONE')")" "permission denied"
check "a student adds theirs" "" "$(as "$A" "select save_app_phone('$PHONE')")"
as "$A" "select save_app_phone('$PHONE')" >/dev/null
check "once, however often the app opens" "1" "$(q "select count(*) from app_phones where user_id = '$A'")"
fails "nobody reads the list" "$(as "$A" "select * from app_phones")" "permission denied"
fails "or writes it directly" "$(as "$A" "insert into app_phones (token, user_id) values ('another-phone-0123456789', '$B')")" "permission denied"
as "$B" "select save_app_phone('$PHONE')" >/dev/null
check "someone else logs in on that phone: it is theirs now" "$B" "$(q "select user_id from app_phones where token = '$PHONE'")"
for i in 1 2 3 4 5 6; do as "$B" "select save_app_phone('phone-number-$i-0123456789')" >/dev/null; done
check "five phones at most, the newest ones" "5 t" "$(q "select count(*) || ' ' || bool_or(token = 'phone-number-6-0123456789') from app_phones where user_id = '$B'" | sed 's/true/t/')"

echo "--- The office answers a payment"
q "insert into fee_receipts (id, student_id, fee_month, amount_pkr, method, paid_to, paid_on, status) values ('$(id 11)', '$A', '2026-12-01', 14000, 'cash', 'Hammad', '2026-12-09', 'pending'), ('$(id 12)', '$A', '2026-11-01', 9500, 'cash', 'Hammad', '2026-11-09', 'pending'), ('$(id 13)', '$A', '2026-10-01', 9500, 'cash', 'Hammad', '2026-10-09', 'pending')" | grep ERROR
check "sending one says nothing" "0" "$(q "select count(*) from inbox_messages where user_id = '$A'")"
q "update fee_receipts set status = 'accepted' where id = '$(id 11)'" | grep ERROR
check "accepted" "Payment accepted | The office has your PKR 14,000 for December. | /dashboard#fees" "$(said receipt_accepted "$A")"
q "update fee_receipts set status = 'rejected', review_note = 'The picture is blurry.' where id = '$(id 12)'" | grep ERROR
check "sent back, with the reason" "Payment not accepted | PKR 9,500 for November: The picture is blurry. | /dashboard#fees" "$(said receipt_back "$A")"
clear_queue; q "update fee_receipts set status = 'rejected' where id = '$(id 13)'" | grep ERROR
check "or without one" "Payment not accepted | PKR 9,500 for October: please send it again. | /dashboard#fees" "$(said receipt_back "$A")"

echo "--- The fee day"
clear_queue; q "delete from fee_receipts where student_id = '$A'"
due() { q "update profiles set fee_start_date = $1, fee_due_date = $1 where id in ('$A', '$C')" | grep ERROR; }
fees() { q "select queue_fee_days()" >/dev/null; count fee_day "$A"; }
fails "students can't start it" "$(as "$A" "select queue_fee_days()")" "permission denied"
due "pk_today() + 1"; check "nothing the day before" "0" "$(fees)"
due "pk_today()"; check "one on the day" "1" "$(fees)"
check "and only one" "1" "$(fees)"
check "with the last day to pay" "$(q "select 'Your monthly fee is due | Please pay by ' || to_char(pk_today() + 3, 'FMDD FMMonth') || '. Open the app to see the amount. | /dashboard#fees'")" "$(said fee_day "$A")"
check "at 9 in the morning, not at midnight" "09:00" "$(q "select to_char(send_at at time zone 'Asia/Karachi', 'HH24:MI') from inbox_messages where kind = 'fee_day' and user_id = '$A'")"
check "not before the office approved them" "0" "$(count fee_day "$C")"
clear_queue; due "pk_today() - 2"; check "still goes out if yesterday was missed" "1" "$(fees)"
clear_queue; due "pk_today() - 3"; check "but never an old one" "0" "$(fees)"
clear_queue; due "pk_today()"
q "insert into fee_receipts (student_id, fee_month, amount_pkr, method, paid_to, paid_on, status) values ('$A', date_trunc('month', pk_today())::date, 14000, 'cash', 'Hammad', pk_today(), 'pending')" | grep ERROR
check "not to someone who already sent it" "0" "$(fees)"
q "update app_settings set value = value || '{\"fee_grace_days\": \"soon\"}' where key = 'operations'; delete from fee_receipts where student_id = '$A'"
check "a broken setting doesn't stop it" "1" "$(fees)"

echo "--- The office changes a time"
T1=$(id 21); T2=$(id 22); D1=$(id 31); S1=$(id 41); S2=$(id 42)
q "insert into pickup_points (id, name) values ('$S1', 'Alert stop one'), ('$S2', 'Alert stop two');
insert into ride_times (id, kind, ride_time, active) values ('$T1', 'arrival', '08:31', true), ('$T2', 'arrival', '10:31', true), ('$D1', 'departure', '16:31', true);
insert into ride_time_stops values ('$T1', '$S1', '06:40'), ('$T1', '$S2', '06:50'), ('$T2', '$S1', '08:40');
insert into weekly_rides (student_id, weekday, arrival_id, stop_id, departure_id) values ('$A', 1, '$T1', '$S1', '$D1'), ('$A', 2, '$T1', '$S1', '$D1'), ('$B', 1, '$T1', '$S2', null)" | grep ERROR
both() { echo "$(count times_changed "$A") $(count times_changed "$B")"; }
clear_queue
q "update ride_time_stops set stop_time = '06:45' where ride_time_id = '$T1' and stop_id = '$S1'"
check "a stop's time: only those who use that stop" "1 0" "$(both)"
check "in plain words" "Your ride times changed | The office changed a time you use. Open the app to check your week. | /dashboard" "$(said times_changed "$A")"
check "ten minutes later, so the office can finish" "t" "$(q "select send_at > now() + interval '9 minutes' from inbox_messages where kind = 'times_changed' and user_id = '$A'")"
q "update ride_times set ride_time = '08:41' where id = '$T1'"
check "the arrival: everyone on it, and still one alert each" "1 1" "$(both)"
clear_queue; q "update ride_times set active = false where id = '$D1'"
check "a departure that stops running" "1 0" "$(both)"
clear_queue; q "update ride_times set active = true where id = '$D1'; update ride_times set ride_time = '10:45' where id = '$T2'; update ride_time_stops set stop_time = stop_time"
check "nothing for a time that comes back, one they don't use, or no real change" "0 0" "$(both)"
clear_queue; q "delete from ride_time_stops where ride_time_id = '$T1' and stop_id = '$S2'"
check "a stop taken off" "0 1" "$(both)"

echo; echo "$pass passed, $fail failed"
