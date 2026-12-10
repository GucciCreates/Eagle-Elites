#!/usr/bin/env bash
# Run with: bash supabase/tests/run.sh (it builds the stand-in database and
# applies the migrations first). Never against a real project.
# Behaviour tests for the ops migrations, run against the local stub database.
# Connection: the usual PG* variables (supabase/tests/run.sh sets them).
P="psql -d ops -tA"
pass=0; fail=0
TODAY=$($P -c "select (now() at time zone 'Asia/Karachi')::date")
TOMORROW=$($P -c "select (now() at time zone 'Asia/Karachi')::date + 1")
WEEKSTART=$($P -c "select d - (extract(isodow from d)::int - 1) from (select '$TODAY'::date d) x")
WEEKDAY=$($P -c "select to_char('$TODAY'::date, 'FMDay')")
A1=a0000000-0000-0000-0000-000000000001; A2=a0000000-0000-0000-0000-000000000002; A3=a0000000-0000-0000-0000-000000000003
D1=d0000000-0000-0000-0000-000000000001; D2=d0000000-0000-0000-0000-000000000002; C1=c0000000-0000-0000-0000-000000000001
S1=50000000-0000-0000-0000-000000000001; S2=50000000-0000-0000-0000-000000000002; S3=50000000-0000-0000-0000-000000000003

as() { local uid=$1; shift; $P -c "set role authenticated; set request.jwt.claim.sub = '$uid'; $*" 2>&1; }
check() { # name, expected, actual
  if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi
}
fails() { # name, output: expect an ERROR
  if [[ "$2" == *ERROR* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal, got [$2]"; fi
}

$P -c "insert into daily_assignments (student_id, assignment_date, driver_id, coaster_id) values
  ('$S1', '$TODAY', '$D1', '$C1'), ('$S2', '$TODAY', '$D1', '$C1'),
  ('$S1', '$TOMORROW', '$D1', '$C1'), ('$S2', '$TOMORROW', '$D1', '$C1'), ('$S3', '$TOMORROW', '$D1', '$C1');
  insert into weekly_schedules values ('$S1', '$WEEKSTART', '$WEEKDAY', '90000000-0000-0000-0000-000000000001', '07:10', '16:30');"

echo "--- Driver roster in pickup order"
check "driver sees own roster, scheduled stop first" "Student One|B-17 MultiGardens|07:10:00
Student Two||" "$(as $D1 "select full_name, coalesce(pickup_point,''), coalesce(morning_time,'') from driver_trip_stops('$TODAY')" | grep -v '^SET')"
check "another driver sees nothing" "0" "$(as $D2 "select count(*) from driver_trip_stops('$TODAY')" | tail -1)"
check "a student can't use the driver roster" "0" "$(as $S1 "select count(*) from driver_trip_stops('$TODAY')" | tail -1)"

echo "--- Vehicle checks"
check "driver records today's check for own vehicle" "INSERT 0 1" "$(as $D1 "insert into vehicle_checks (driver_id, coaster_id, check_date, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok) values ('$D1', '$C1', '$TODAY', true, true, true, false, true)" | tail -1)"
fails "driver can't check a vehicle that isn't theirs" "$(as $D2 "insert into vehicle_checks (driver_id, coaster_id, check_date, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok) values ('$D2', '$C1', '$TODAY', true, true, true, true, true)")"
fails "driver can't backdate a check" "$(as $D2 "insert into vehicle_checks (driver_id, check_date, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok) values ('$D2', '$TODAY'::date - 1, true, true, true, true, true)")"
fails "driver can't file a check for someone else" "$(as $D1 "insert into vehicle_checks (driver_id, check_date, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok) values ('$D2', '$TODAY', true, true, true, true, true)")"
check "failed item shows as not all OK, admin can read" "f" "$(as $A1 "select all_ok from vehicle_checks" | tail -1)"
check "students can't read vehicle checks" "0" "$(as $S1 "select count(*) from vehicle_checks" | tail -1)"

echo "--- Trip events"
fails "drivers can't write events directly (server does it)" "$(as $D1 "insert into trip_events (driver_id, trip_date, leg, kind) values ('$D1', '$TODAY', 'morning', 'on_the_way')")"
$P -c "insert into trip_events (driver_id, trip_date, leg, kind) values ('$D1', '$TODAY', 'morning', 'on_the_way')"
fails "a problem needs a type" "$($P -c "insert into trip_events (driver_id, trip_date, leg, kind) values ('$D1', '$TODAY', 'morning', 'problem')" 2>&1)"
check "student on that trip sees the update" "1" "$(as $S1 "select count(*) from trip_events" | tail -1)"
check "student not on that trip doesn't" "0" "$(as $S3 "select count(*) from trip_events where trip_date = '$TODAY'" | tail -1)"
check "driver sees own events" "1" "$(as $D1 "select count(*) from trip_events" | tail -1)"

echo "--- Not riding (ride_skips)"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"23:59\"}' where key = 'operations'"
check "student skips tomorrow before the cutoff" "INSERT 0 1" "$(as $S1 "insert into ride_skips (student_id, skip_date) values ('$S1', '$TOMORROW')" | tail -1)"
check "their seat for tomorrow is freed" "0" "$($P -c "select count(*) from daily_assignments where student_id = '$S1' and assignment_date = '$TOMORROW'")"
check "other students keep their seats" "2" "$($P -c "select count(*) from daily_assignments where assignment_date = '$TOMORROW'")"
fails "can't skip today" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S2', '$TODAY')")"
fails "can't skip more than two weeks ahead" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S2', '$TODAY'::date + 20)")"
fails "can't skip for another student" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S3', '$TODAY'::date + 3)")"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"00:00\"}' where key = 'operations'"
fails "tomorrow is closed after the cutoff" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S2', '$TOMORROW')")"
fails "and can't be undone after the cutoff" "$(as $S1 "delete from ride_skips where skip_date = '$TOMORROW'" ; as $S1 "select case when count(*) = 1 then 'ERROR still there' else 'removed' end from ride_skips where skip_date = '$TOMORROW'" | tail -1 | sed 's/removed/removed (no error)/')"
check "later days still open after the cutoff" "INSERT 0 1" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S2', '$TODAY'::date + 3)" | tail -1)"
check "students see only their own skips" "1" "$(as $S2 "select count(*) from ride_skips" | tail -1)"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"21:00\"}' where key = 'operations'"

echo "--- Holidays cancel trips"
$P -c "update daily_assignments set attendance_status = 'present' where student_id = '$S2' and assignment_date = '$TOMORROW'"
as $A1 "insert into holidays (date, reason) values ('$TOMORROW', 'Test holiday')" >/dev/null
check "unmarked trips on the holiday are removed, marked ones kept" "$S2|present" "$($P -c "select student_id, attendance_status from daily_assignments where assignment_date = '$TOMORROW'")"
check "other days untouched" "2" "$($P -c "select count(*) from daily_assignments where assignment_date = '$TODAY'")"

echo "--- Staff roles"
check "existing admins start as owner" "owner" "$($P -c "select staff_role from admin_users where id = '$A2'")"
check "owner assigns roles" "UPDATE 1" "$(as $A1 "update admin_users set staff_role = 'operations' where id = '$A2'" | tail -1)"
as $A1 "update admin_users set staff_role = 'accounts' where id = '$A3'" >/dev/null
fails "non-owner can't change roles" "$(as $A2 "update admin_users set staff_role = 'owner' where id = '$A2'")"
fails "can't remove the last owner" "$(as $A1 "update admin_users set staff_role = 'operations' where id = '$A1'")"
check "operations staff can't see fee payments" "0" "$(as $A2 "select count(*) from fee_payments" | tail -1)"
check "accounts staff can" "1" "$(as $A3 "select count(*) from fee_payments" | tail -1)"
check "owner can" "1" "$(as $A1 "select count(*) from fee_payments" | tail -1)"
fails "accounts staff can't add holidays" "$(as $A3 "insert into holidays (date, reason) values ('$TODAY'::date + 5, 'x')")"
check "accounts staff can't change trips (no rows changed)" "UPDATE 0" "$(as $A3 "update daily_assignments set attendance_status = 'absent' where assignment_date = '$TODAY'" | tail -1)"
check "accounts staff can still read trips" "2" "$(as $A3 "select count(*) from daily_assignments where assignment_date = '$TODAY'" | tail -1)"
check "operations staff can add holidays" "INSERT 0 1" "$(as $A2 "insert into holidays (date, reason) values ('$TODAY'::date + 6, 'Ops holiday')" | tail -1)"
check "drivers unaffected by staff rules (vehicle check update)" "UPDATE 1" "$(as $D1 "update vehicle_checks set brakes_ok = true where driver_id = '$D1'" | tail -1)"

echo "--- Driver app v2: phone numbers, expenses, leave"
check "driver sees phone numbers for today's riders" "03000000001
03000000002" "$(as $D1 "select phone from driver_trip_stops('$TODAY') order by phone" | grep -v '^SET')"
check "but not for tomorrow's" "0" "$(as $D1 "select count(phone) from driver_trip_stops('$TOMORROW')" | tail -1)"
check "another driver sees no numbers" "0" "$(as $D2 "select count(*) from driver_trip_stops('$TODAY')" | tail -1)"
check "driver logs today's fuel" "INSERT 0 1" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, coaster_id, expense_date, kind, amount_pkr, receipt_path) values ('$D1', '$D1', '$C1', '$TODAY', 'fuel', 8000, '$D1/r1.jpg')" | tail -1)"
fails "driver can't log for another driver" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, expense_date, kind, amount_pkr) values ('$D2', '$D1', '$TODAY', 'fuel', 100)")"
fails "driver can't log an 'other' expense" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, expense_date, kind, amount_pkr) values ('$D1', '$D1', '$TODAY', 'other', 100)")"
fails "driver can't backdate past a week" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, expense_date, kind, amount_pkr) values ('$D1', '$D1', '$TODAY'::date - 8, 'fuel', 100)")"
fails "driver can't point at someone else's receipt" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, expense_date, kind, amount_pkr, receipt_path) values ('$D1', '$D1', '$TODAY', 'fuel', 100, '$D2/x.jpg')")"
fails "amount must be positive" "$(as $D1 "insert into vehicle_expenses (driver_id, recorded_by, expense_date, kind, amount_pkr) values ('$D1', '$D1', '$TODAY', 'fuel', 0)")"
check "other drivers can't see it" "0" "$(as $D2 "select count(*) from vehicle_expenses" | tail -1)"
check "students can't see it" "0" "$(as $S1 "select count(*) from vehicle_expenses" | tail -1)"
check "admin sees it" "1" "$(as $A1 "select count(*) from vehicle_expenses" | tail -1)"
check "driver can't change a logged expense (no rows)" "UPDATE 0" "$(as $D1 "update vehicle_expenses set amount_pkr = 1" | tail -1)"
check "driver asks for leave" "INSERT 0 1" "$(as $D1 "insert into driver_leave_requests (driver_id, start_date, end_date, reason) values ('$D1', '$TOMORROW', '$TOMORROW'::date + 1, 'Family wedding')" | tail -1)"
fails "can't ask for leave in the past" "$(as $D1 "insert into driver_leave_requests (driver_id, start_date, end_date) values ('$D1', '$TODAY'::date - 1, '$TODAY')")"
fails "can't approve own leave" "$(as $D1 "insert into driver_leave_requests (driver_id, start_date, end_date, status) values ('$D1', '$TOMORROW', '$TOMORROW', 'approved')")"
fails "end before start is refused" "$(as $D1 "insert into driver_leave_requests (driver_id, start_date, end_date) values ('$D1', '$TOMORROW'::date + 2, '$TOMORROW')")"
check "driver can't change the decision (no rows)" "UPDATE 0" "$(as $D1 "update driver_leave_requests set status = 'approved'" | tail -1)"
check "other drivers can't see it" "0" "$(as $D2 "select count(*) from driver_leave_requests" | tail -1)"
check "admin approves" "UPDATE 1" "$(as $A1 "update driver_leave_requests set status = 'approved', decided_by = '$A1', decided_at = now()" | tail -1)"

echo "--- Student app v2: pause my seat"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"23:59\"}' where key = 'operations'"
$P -c "insert into daily_assignments (student_id, assignment_date, driver_id, coaster_id) values ('$S3', '$TODAY'::date + 2, '$D1', '$C1'), ('$S3', '$TODAY'::date + 3, '$D1', '$C1'), ('$S3', '$TODAY'::date + 9, '$D1', '$C1')"
$P -c "update daily_assignments set attendance_status = 'present' where student_id = '$S3' and assignment_date = '$TODAY'::date + 3"
check "student pauses next week" "INSERT 0 1" "$(as $S3 "insert into seat_pauses (student_id, start_date, end_date, reason) values ('$S3', '$TODAY'::date + 2, '$TODAY'::date + 5, 'Exams')" | tail -1)"
check "unmarked trips in the pause are freed, marked ones and later days kept" "3|9" "$($P -c "select string_agg((assignment_date - '$TODAY'::date)::text, '|' order by assignment_date) from daily_assignments where student_id = '$S3' and assignment_date > '$TODAY'::date + 1")"
fails "can't pause from today" "$(as $S2 "insert into seat_pauses (student_id, start_date, end_date) values ('$S2', '$TODAY', '$TODAY'::date + 3)")"
fails "can't pause for another student" "$(as $S2 "insert into seat_pauses (student_id, start_date, end_date) values ('$S3', '$TODAY'::date + 10, '$TODAY'::date + 12)")"
fails "can't overlap an existing pause" "$(as $S3 "insert into seat_pauses (student_id, start_date, end_date) values ('$S3', '$TODAY'::date + 5, '$TODAY'::date + 8)")"
fails "can't pause longer than four months" "$(as $S2 "insert into seat_pauses (student_id, start_date, end_date) values ('$S2', '$TODAY'::date + 2, '$TODAY'::date + 200)")"
fails "end can't be before start" "$(as $S2 "insert into seat_pauses (student_id, start_date, end_date) values ('$S2', '$TODAY'::date + 5, '$TODAY'::date + 2)")"
fails "can't lengthen a pause" "$(as $S3 "update seat_pauses set end_date = '$TODAY'::date + 9 where student_id = '$S3'")"
check "can end a pause early" "UPDATE 1" "$(as $S3 "update seat_pauses set end_date = '$TODAY'::date + 3 where student_id = '$S3'" | tail -1)"
check "can cancel a pause that hasn't started" "DELETE 1" "$(as $S3 "delete from seat_pauses where student_id = '$S3'" | tail -1)"
as $S2 "insert into seat_pauses (student_id, start_date, end_date) values ('$S2', '$TODAY'::date + 1, '$TODAY'::date + 4)" >/dev/null
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"00:00\"}' where key = 'operations'"
fails "after the cutoff a pause starting tomorrow can't be cancelled" "$(as $S2 "delete from seat_pauses where student_id = '$S2'"; as $S2 "select case when count(*) = 1 then 'ERROR still there' else 'removed' end from seat_pauses" | tail -1 | sed 's/removed/removed (no error)/')"
fails "after the cutoff tomorrow can't be added" "$(as $S1 "insert into seat_pauses (student_id, start_date, end_date) values ('$S1', '$TOMORROW', '$TODAY'::date + 3)")"
check "students see only their own pauses" "1" "$(as $S2 "select count(*) from seat_pauses" | tail -1)"
check "admins see all pauses" "1" "$(as $A1 "select count(*) from seat_pauses" | tail -1)"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"21:00\"}' where key = 'operations'"

echo "--- Student app v2: ride ratings"
$P -c "update daily_assignments set attendance_status = 'absent' where student_id = '$S2' and assignment_date = '$TODAY'"
check "student rates today's ride; driver and van filled in" "$D1|$C1|4" "$(as $S1 "insert into ride_ratings (student_id, trip_date, leg, stars, issues, driver_id) values ('$S1', '$TODAY', 'morning', 4, '{late}', '$D2') returning driver_id, coaster_id, stars" | grep -v '^SET\|^INSERT')"
fails "only once per trip leg" "$(as $S1 "insert into ride_ratings (student_id, trip_date, leg, stars) values ('$S1', '$TODAY', 'morning', 5)")"
fails "can't rate a trip they were absent from" "$(as $S2 "insert into ride_ratings (student_id, trip_date, leg, stars) values ('$S2', '$TODAY', 'morning', 1)")"
fails "can't rate a trip they weren't on" "$(as $S3 "insert into ride_ratings (student_id, trip_date, leg, stars) values ('$S3', '$TODAY', 'morning', 1)")"
fails "can't rate as someone else" "$(as $S3 "insert into ride_ratings (student_id, trip_date, leg, stars) values ('$S1', '$TODAY', 'evening', 1)")"
fails "stars must be 1 to 5" "$(as $S1 "insert into ride_ratings (student_id, trip_date, leg, stars) values ('$S1', '$TODAY', 'evening', 6)")"
fails "only known issues" "$(as $S1 "insert into ride_ratings (student_id, trip_date, leg, stars, issues) values ('$S1', '$TODAY', 'evening', 2, '{rude}')")"
check "students can't change a rating" "UPDATE 0" "$(as $S1 "update ride_ratings set stars = 5" | tail -1)"
check "drivers can't read ratings" "0" "$(as $D1 "select count(*) from ride_ratings" | tail -1)"
check "other students can't read it" "0" "$(as $S3 "select count(*) from ride_ratings" | tail -1)"
check "admins can" "1" "$(as $A1 "select count(*) from ride_ratings" | tail -1)"

echo "--- Student app v2: fee receipts"
MONTH=$($P -c "select date_trunc('month', (now() at time zone 'Asia/Karachi')::date)::date")
check "student sends this month's receipt" "INSERT 0 1" "$(as $S1 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id, proof_path) values ('$S1', '$MONTH', 9500, 'TX1234', '$S1/fee-1.jpg')" | tail -1)"
fails "one live receipt per month" "$(as $S1 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S1', '$MONTH', 9500, 'TX9999')")"
fails "can't mark own receipt accepted" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id, status) values ('$S2', '$MONTH', 9500, 'TX5555', 'accepted')")"
fails "can't point at another student's file" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id, proof_path) values ('$S2', '$MONTH', 9500, 'TX5555', '$S1/fee-1.jpg')")"
fails "can't send for another student" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S1', '$MONTH', 9500, 'TX5555')")"
fails "month must be the 1st" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S2', '$MONTH'::date + 3, 9500, 'TX5555')")"
fails "not a month far in the past" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S2', '$MONTH'::date - interval '6 months', 9500, 'TX5555')")"
fails "transaction ID needs 4+ characters" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S2', '$MONTH', 9500, ' 12 ')")"
check "students can't review their own receipt" "UPDATE 0" "$(as $S1 "update fee_receipts set status = 'accepted'" | tail -1)"
check "other students can't see it" "0" "$(as $S2 "select count(*) from fee_receipts" | tail -1)"
check "admin rejects it" "UPDATE 1" "$(as $A1 "update fee_receipts set status = 'rejected', reviewed_by = '$A1', reviewed_at = now(), review_note = 'Blurry'" | tail -1)"
check "after a rejection the student can send again" "INSERT 0 1" "$(as $S1 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S1', '$MONTH', 9500, 'TX4321')" | tail -1)"

echo "--- Admin app v2: pickup times and strikes"
S4=50000000-0000-0000-0000-000000000004; S5=50000000-0000-0000-0000-000000000005; S7=50000000-0000-0000-0000-000000000007
MSTART=$($P -c "select date_trunc('month', '$TOMORROW'::date)::date")
$P -c "insert into profiles (id, full_name, phone) values ('$S4', 'Student Four', '03000000004'), ('$S5', 'Student Five', '03000000005'), ('$S7', 'Student Seven', '03000000007');
  insert into daily_assignments (student_id, assignment_date, driver_id, coaster_id) values
  ('$S4', '$TODAY', '$D1', '$C1'), ('$S4', '$TODAY'::date - 1, '$D1', '$C1'), ('$S4', '$TODAY'::date - 2, '$D1', '$C1'), ('$S4', '$TODAY'::date - 3, '$D1', '$C1'),
  ('$S5', '$TODAY', '$D1', '$C1'), ('$S5', '$TOMORROW', '$D1', '$C1'), ('$S5', '$TODAY'::date - 1, '$D1', '$C1'), ('$S7', '$TOMORROW', '$D1', '$C1');
  insert into weekly_schedules values ('$S5', ('$TODAY'::date - 1) - (extract(isodow from '$TODAY'::date - 1)::int - 1), to_char('$TODAY'::date - 1, 'FMDay'), null, '07:30', '16:30');
  insert into student_strikes (student_id, strike_date, kind, points, note) values ('$S7', '$MSTART', 'late_cancel', 0, 'x'), ('$S7', '$MSTART'::date + 1, 'late_cancel', 0, 'x')" >/dev/null
check "new settings have defaults" "3|2|" "$($P -c "select value->>'wait_minutes', value->>'fee_due_day', coalesce(value->>'clean_month_discount_pkr', '') from app_settings where key = 'operations'")"
check "driver taps I'm here (an offline tap keeps its time)" "t" "$(as $D1 "update daily_assignments set driver_arrived_at = now() - interval '10 minutes' where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null; $P -c "select driver_arrived_at < now() - interval '9 minutes' from daily_assignments where student_id = '$S4' and assignment_date = '$TODAY'")"
check "a made-up time from another day is replaced" "t" "$(as $D1 "update daily_assignments set driver_arrived_at = '2000-01-01' where student_id = '$S5' and assignment_date = '$TODAY'" >/dev/null; $P -c "select (driver_arrived_at at time zone 'Asia/Karachi')::date = '$TODAY' from daily_assignments where student_id = '$S5' and assignment_date = '$TODAY'")"
check "the arrival time can't be moved later" "t" "$(as $D1 "update daily_assignments set driver_arrived_at = now() where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null; $P -c "select driver_arrived_at < now() - interval '9 minutes' from daily_assignments where student_id = '$S4' and assignment_date = '$TODAY'")"
as $D1 "update daily_assignments set attendance_status = 'present' where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null
check "picked up 10 min after I'm here: kept the van waiting (1/2)" "kept_waiting|0.5|Van waited 10 min" "$($P -c "select kind, points, note from student_strikes where student_id = '$S4'")"
as $D1 "update daily_assignments set attendance_status = null where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null
check "undo removes it" "0" "$($P -c "select count(*) from student_strikes where student_id = '$S4'")"
as $D1 "update daily_assignments set attendance_status = 'present' where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null
check "picked up within the wait: no strike" "0" "$(as $D1 "update daily_assignments set driver_arrived_at = now() where student_id = '$S5' and assignment_date = '$TODAY'; update daily_assignments set attendance_status = 'present' where student_id = '$S5' and assignment_date = '$TODAY'" >/dev/null; $P -c "select count(*) from student_strikes where student_id = '$S5'")"
$P -c "update daily_assignments set driver_arrived_at = ('$TODAY'::date - 1 + time '07:40') at time zone 'Asia/Karachi' where student_id = '$S5' and assignment_date = '$TODAY'::date - 1" >/dev/null
check "van 10 min late, student not there: no strike" "0" "$(as $D1 "update daily_assignments set attendance_status = 'absent' where student_id = '$S5' and assignment_date = '$TODAY'::date - 1" >/dev/null; $P -c "select count(*) from student_strikes where student_id = '$S5'")"
as $D1 "update daily_assignments set attendance_status = 'absent' where student_id = '$S4' and assignment_date = '$TODAY'::date - 3" >/dev/null
as $D1 "update daily_assignments set attendance_status = 'absent' where student_id = '$S4' and assignment_date = '$TODAY'::date - 2" >/dev/null
check "two no-shows, no pause yet" "2|0" "$($P -c "select (select count(*) from student_strikes where student_id = '$S4' and kind = 'no_show'), (select count(*) from seat_pauses where student_id = '$S4')")"
as $D1 "update daily_assignments set attendance_status = 'absent' where student_id = '$S4' and assignment_date = '$TODAY'::date - 1" >/dev/null
check "third no-show in a row pauses the seat for a week from the day after tomorrow" "2|8" "$($P -c "select start_date - '$TODAY'::date, end_date - '$TODAY'::date from seat_pauses where student_id = '$S4'")"
check "points: three no-shows and a wait" "3.5" "$(as $A1 "select student_strike_points('$S4')" | tail -1)"
as $D1 "update daily_assignments set attendance_status = null where student_id = '$S4' and assignment_date = '$TODAY'::date - 1" >/dev/null
check "undo of a no-show removes that strike" "2.5" "$(as $A1 "select student_strike_points('$S4')" | tail -1)"
check "after two clean weeks one point comes off" "1.5" "$(as $A1 "select student_strike_points('$S4', '$TODAY'::date + 20)" | tail -1)"
check "and after 30 days nothing counts" "0" "$(as $A1 "select student_strike_points('$S4', '$TODAY'::date + 31)" | tail -1)"
check "students see their own points" "2.5" "$(as $S4 "select student_strike_points('$S4')" | tail -1)"
check "but not someone else's" "" "$(as $S5 "select student_strike_points('$S4')" | tail -1)"

echo "--- Admin app v2: appeals"
NS=$($P -c "select id from student_strikes where student_id = '$S4' and strike_date = '$TODAY'::date - 3")
fails "appeal needs a reason" "$(as $S4 "select appeal_strike('$NS', ' ')")"
fails "can't appeal another student's strike" "$(as $S5 "select appeal_strike('$NS', 'I was there')")"
check "student appeals" "appealed" "$(as $S4 "select appeal_strike('$NS', 'I was sick, told the office')" >/dev/null; $P -c "select status from student_strikes where id = '$NS'")"
fails "only one appeal per strike" "$(as $S4 "select appeal_strike('$NS', 'Again')")"
check "a waiting appeal still counts" "2.5" "$(as $A1 "select student_strike_points('$S4')" | tail -1)"
check "students can't change strikes themselves" "UPDATE 0" "$(as $S4 "update student_strikes set status = 'forgiven'" | tail -1)"
check "admin forgives it" "1.5" "$(as $A1 "update student_strikes set status = 'forgiven', decided_by = '$A1', decided_at = now() where id = '$NS'" >/dev/null; as $A1 "select student_strike_points('$S4')" | tail -1)"
check "students see only their own strikes" "3" "$(as $S4 "select count(*) from student_strikes" | tail -1)"
check "drivers see none" "0" "$(as $D1 "select count(*) from student_strikes" | tail -1)"

echo "--- Admin app v2: can't make it (late cancel)"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"23:59\"}' where key = 'operations'" >/dev/null
fails "before the cutoff, use Not riding instead" "$(as $S5 "select late_cancel_ride('$TOMORROW', 'Fever')")"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"00:00\"}' where key = 'operations'" >/dev/null
fails "needs a reason" "$(as $S5 "select late_cancel_ride('$TOMORROW', '')")"
fails "not after the van reached you" "$(as $S5 "select late_cancel_ride('$TODAY', 'Fever')")"
fails "no ride that day" "$(as $S4 "select late_cancel_ride('$TOMORROW', 'Fever')")"
check "after the cutoff: free emergency cancel" "absent|0.0|t" "$(as $S5 "select late_cancel_ride('$TOMORROW', 'Fever')" >/dev/null; $P -c "select d.attendance_status, s.points, s.note like 'Free emergency cancel (1 of 2%' from daily_assignments d join student_strikes s on s.student_id = d.student_id and s.strike_date = d.assignment_date where d.student_id = '$S5' and d.assignment_date = '$TOMORROW'")"
check "the third in a month is 1/2 strike" "0.5" "$(as $S7 "select late_cancel_ride('$TOMORROW', 'Bus strike')" >/dev/null; $P -c "select points from student_strikes where student_id = '$S7' and strike_date = '$TOMORROW'")"
$P -c "insert into weekly_schedules values ('$S4', '$TOMORROW'::date - (extract(isodow from '$TOMORROW'::date)::int - 1), to_char('$TOMORROW'::date, 'FMDay'), null, '07:30', '16:30')" >/dev/null
check "before tomorrow's plan is out: day marked not riding, strike recorded" "1|late_cancel" "$(as $S4 "select late_cancel_ride('$TOMORROW', 'Family emergency')" >/dev/null; $P -c "select (select count(*) from ride_skips where student_id = '$S4' and skip_date = '$TOMORROW'), (select kind from student_strikes where student_id = '$S4' and strike_date = '$TOMORROW')")"
fails "not twice" "$(as $S4 "select late_cancel_ride('$TOMORROW', 'Again')")"
fails "the normal Not riding is still closed after the cutoff" "$(as $S5 "insert into ride_skips (student_id, skip_date) values ('$S5', '$TOMORROW')")"
check "a student can't set the van's arrival time" "f" "$(as $S7 "update daily_assignments set driver_arrived_at = now() where student_id = '$S7'" >/dev/null; $P -c "select bool_or(driver_arrived_at is not null) from daily_assignments where student_id = '$S7'")"
check "or mark their own attendance" "absent" "$(as $S7 "update daily_assignments set attendance_status = 'present' where student_id = '$S7' and assignment_date = '$TOMORROW'" >/dev/null; $P -c "select attendance_status from daily_assignments where student_id = '$S7' and assignment_date = '$TOMORROW'")"
check "the driver can't set a cancel reason" "" "$(as $D1 "update daily_assignments set late_cancel_reason = 'x' where student_id = '$S4' and assignment_date = '$TODAY'" >/dev/null; $P -c "select coalesce(late_cancel_reason, '') from daily_assignments where student_id = '$S4' and assignment_date = '$TODAY'")"
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"21:00\"}' where key = 'operations'" >/dev/null

echo "--- Admin app v2: private settings"
check "students can't read private admin settings" "0" "$(as $S1 "select count(*) from admin_private_settings" | tail -1)"
check "admins can" "1" "$(as $A1 "select count(*) from admin_private_settings" | tail -1)"

echo "--- Safety and seats: extra rides (seat swap)"
R1=70000000-0000-0000-0000-000000000001
S5=50000000-0000-0000-0000-000000000015; S6=50000000-0000-0000-0000-000000000016; S7=50000000-0000-0000-0000-000000000017
$P -c "insert into routes (id, name) values ('$R1', 'Route One');
  insert into profiles (id, full_name, status, route_id) values ('$S5', 'Student Five', 'active', '$R1'), ('$S6', 'Student Six', 'active', '$R1'), ('$S7', 'Student Seven', 'pending', '$R1');
  insert into daily_assignments (student_id, assignment_date, route_id, driver_id, coaster_id, driver_name) values
    ('$S5', '$TODAY'::date + 3, '$R1', '$D1', '$C1', 'Driver One'), ('$S5', '$TODAY', '$R1', '$D1', '$C1', 'Driver One');" >/dev/null
check "active student asks for an extra ride" "INSERT 0 1" "$(as $S6 "insert into extra_ride_requests (student_id, ride_date) values ('$S6', '$TODAY'::date + 3)" | tail -1)"
fails "a student who isn't active can't ask" "$(as $S7 "insert into extra_ride_requests (student_id, ride_date) values ('$S7', '$TODAY'::date + 3)")"
fails "can't ask for today" "$(as $S6 "insert into extra_ride_requests (student_id, ride_date) values ('$S6', '$TODAY')")"
fails "can't ask for someone else" "$(as $S6 "insert into extra_ride_requests (student_id, ride_date) values ('$S5', '$TODAY'::date + 4)")"
fails "can't mark own request as given" "$(as $S6 "update extra_ride_requests set status = 'given' where student_id = '$S6'")"
as $S5 "insert into ride_skips (student_id, skip_date) values ('$S5', '$TODAY'::date + 3)" >/dev/null
check "a skipped seat goes to the first student waiting, same van and driver" "$D1|$C1|$R1" "$($P -c "select driver_id, coaster_id, route_id from daily_assignments where student_id = '$S6' and assignment_date = '$TODAY'::date + 3")"
check "their request shows as given" "given" "$($P -c "select status from extra_ride_requests where student_id = '$S6'")"
fails "a given ride can't be withdrawn by the student" "$(as $S6 "update extra_ride_requests set status = 'cancelled' where student_id = '$S6'")"
$P -c "insert into daily_assignments (student_id, assignment_date, route_id, driver_id, coaster_id) values ('$S5', '$TODAY'::date + 5, '$R1', '$D1', '$C1')" >/dev/null
as $S6 "insert into extra_ride_requests (student_id, ride_date) values ('$S6', '$TODAY'::date + 5)" >/dev/null
$P -c "delete from daily_assignments where student_id = '$S5' and assignment_date = '$TODAY'::date + 5" >/dev/null
check "a seat an admin removes isn't given away" "0|waiting" "$($P -c "select (select count(*) from daily_assignments where student_id = '$S6' and assignment_date = '$TODAY'::date + 5), (select status from extra_ride_requests where student_id = '$S6' and ride_date = '$TODAY'::date + 5)")"
check "student can withdraw a waiting request" "UPDATE 1" "$(as $S6 "update extra_ride_requests set status = 'cancelled' where student_id = '$S6' and ride_date = '$TODAY'::date + 5" | tail -1)"
check "students see only their own requests" "0" "$(as $S5 "select count(*) from extra_ride_requests" | tail -1)"

echo "--- Extra-day fees"
X3="student_id = '$S6' and ride_date = '$TODAY'::date + 3"; X5="student_id = '$S6' and ride_date = '$TODAY'::date + 5"
as $S6 "insert into extra_ride_requests (student_id, ride_date, fee, fee_paid_at) values ('$S6', '$TODAY'::date + 6, 1, now())" >/dev/null
check "a student can't set a fee or mark it paid when asking" "|" "$($P -c "select fee, fee_paid_at from extra_ride_requests where student_id = '$S6' and ride_date = '$TODAY'::date + 6")"
check "office sets a fee on a given extra day" "UPDATE 1" "$(as $A1 "update extra_ride_requests set fee = 500 where $X3" | tail -1)"
check "the student sees their fee" "500.00|" "$(as $S6 "select fee, fee_paid_at from extra_ride_requests where $X3" | tail -1)"
fails "a fee of zero is refused (leave it empty for no fee)" "$(as $A1 "update extra_ride_requests set fee = 0 where $X3")"
fails "a student can't change a given day's fee" "$(as $S6 "update extra_ride_requests set fee = 1 where $X3")"
as $A1 "update extra_ride_requests set fee = 300 where $X5" >/dev/null
as $S6 "update extra_ride_requests set status = 'waiting', fee = 1, fee_paid_at = now() where $X5" >/dev/null
check "asking again keeps the office's fee, unpaid" "waiting|300.00|" "$($P -c "select status, fee, fee_paid_at from extra_ride_requests where $X5")"
as $A1 "update extra_ride_requests set fee_paid_at = now() where $X3" >/dev/null
check "marking it paid records who did it" "$A1" "$($P -c "select fee_paid_by from extra_ride_requests where $X3")"
as $A1 "update extra_ride_requests set fee = null where $X3" >/dev/null
check "removing the fee clears the payment" "||" "$($P -c "select fee, fee_paid_at, fee_paid_by from extra_ride_requests where $X3")"

echo "--- Safety and seats: live van location (follows the trip)"
ev() { $P -c "insert into trip_events (driver_id, trip_date, leg, kind, problem_type, created_at) values ('$D1', '$TODAY', 'morning', '$1', $2, now() + interval '$3 seconds')" >/dev/null; }
fails "no location before the trip starts" "$(as $D1 "insert into van_locations (driver_id, leg, latitude, longitude) values ('$D1', 'evening', 33.6844, 73.0479)")"
ev on_the_way null 10
check "driver shares their location once on the way" "INSERT 0 1" "$(as $D1 "insert into van_locations (driver_id, trip_date, leg, latitude, longitude) values ('$D1', '2000-01-01', 'morning', 33.6844, 73.0479)" | tail -1)"
check "the date comes from the server" "$TODAY" "$($P -c "select trip_date from van_locations where driver_id = '$D1'")"
check "a rider on that van today sees it" "1" "$(as $S5 "select count(*) from van_locations" | tail -1)"
check "a student not on that van doesn't" "0" "$(as $S6 "select count(*) from van_locations" | tail -1)"
check "the van's rider can ask if its trip is running" "t" "$(as $S5 "select van_trip_live('$D1', '$TODAY', 'morning')" | tail -1)"
check "the driver can ask about their own trip" "t" "$(as $D1 "select van_trip_live('$D1', '$TODAY', 'morning')" | tail -1)"
check "staff can ask about any trip" "t" "$(as $A1 "select van_trip_live('$D1', '$TODAY', 'morning')" | tail -1)"
check "a student not on that van gets no answer" "f" "$(as $S6 "select van_trip_live('$D1', '$TODAY', 'morning')" | tail -1)"
check "another driver gets no answer" "f" "$(as $D2 "select van_trip_live('$D1', '$TODAY', 'morning')" | tail -1)"
fails "app users can't call the internal trip check" "$(as $S6 "select van_trip_running('$D1', '$TODAY', 'morning')")"
fails "signed-out visitors can't call the trip check" "$($P -c "set role anon; select van_trip_live('$D1', '$TODAY', 'morning')" 2>&1)"
fails "a driver can't post another driver's location" "$(as $D2 "insert into van_locations (driver_id, leg, latitude, longitude) values ('$D1', 'morning', 1, 1)")"
ev problem "'breakdown'" 20
check "a problem keeps the van on the map: driver updates" "UPDATE 1" "$(as $D1 "update van_locations set latitude = 33.7 where driver_id = '$D1'" | tail -1)"
check "a problem keeps the van on the map: rider sees it" "1" "$(as $S5 "select count(*) from van_locations" | tail -1)"
$P -c "alter table van_locations disable trigger van_locations_stamp; update van_locations set updated_at = now() - interval '11 minutes'; alter table van_locations enable trigger van_locations_stamp" >/dev/null
check "an old location stops showing" "0" "$(as $S5 "select count(*) from van_locations" | tail -1)"
check "staff still see it" "1" "$(as $A1 "select count(*) from van_locations" | tail -1)"
as $D1 "update van_locations set latitude = 33.71 where driver_id = '$D1'" >/dev/null
ev arrived null 30
check "arrived removes the location" "0" "$($P -c "select count(*) from van_locations where driver_id = '$D1'")"
fails "no location after arrived (a late upload is refused)" "$(as $D1 "insert into van_locations (driver_id, leg, latitude, longitude) values ('$D1', 'morning', 33.6844, 73.0479)")"
check "the evening leg is separate: shares once its trip starts" "INSERT 0 1" "$($P -c "insert into trip_events (driver_id, trip_date, leg, kind, created_at) values ('$D1', '$TODAY', 'evening', 'on_the_way', now() + interval '40 seconds')" >/dev/null; as $D1 "insert into van_locations (driver_id, leg, latitude, longitude) values ('$D1', 'evening', 33.6844, 73.0479)" | tail -1)"
check "driver removes it when the trip ends" "DELETE 1" "$(as $D1 "delete from van_locations where driver_id = '$D1'" | tail -1)"
# One location per driver: D1's evening trip is running, D2 has no trip running.
LOC="insert into van_locations (driver_id, trip_date, leg, latitude, longitude) values ('$D1', '$TODAY', 'evening', 2, 2), ('$D2', '$TODAY', 'morning', 1, 1)"
$P -c "$LOC" >/dev/null
check "re-running the update clears only locations of ended trips" "$D1" "$(psql -d ops -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261208000000_van_location_trip_gate.sql >/dev/null 2>&1; $P -c "select string_agg(driver_id::text, ',') from van_locations")"
$P -c "delete from van_locations; $LOC" >/dev/null
check "the tidy-up gives the same result whoever runs it" "$D1" "$($P -c "set request.jwt.claim.sub = '$S6'; delete from van_locations v where not van_trip_running(v.driver_id, v.trip_date, v.leg)" >/dev/null; $P -c "select string_agg(driver_id::text, ',') from van_locations")"
$P -c "delete from van_locations" >/dev/null

echo "--- Safety and seats: SOS and reports"
as $S5 "insert into incidents (kind, note) values ('sos', 'Help')" >/dev/null
check "student SOS is linked to today's driver and van" "student|$D1|$C1|open" "$($P -c "select reporter_role, driver_id, coaster_id, status from incidents where reporter_id = '$S5'")"
check "the driver can't read a report about them" "0" "$(as $D1 "select count(*) from incidents" | tail -1)"
as $D1 "insert into incidents (kind) values ('breakdown')" >/dev/null
check "a driver's report is marked as from the driver" "driver" "$($P -c "select reporter_role from incidents where reporter_id = '$D1'")"
check "the reporter can't close it" "UPDATE 0" "$(as $S5 "update incidents set status = 'closed'" | tail -1)"
check "staff see every report" "2" "$(as $A1 "select count(*) from incidents" | tail -1)"
check "staff closing a report records who and when" "closed|t" "$(as $A1 "update incidents set status = 'closed' where reporter_id = '$S5' returning status, handled_at is not null" | grep "|")"

echo "--- Safety and seats: driver checks and agreement"
$P -c "update drivers set cnic_checked_on = '$TODAY', licence_checked_on = '$TODAY', licence_expires_on = '$TODAY'::date - 1, police_check_on = '$TODAY', driving_since = 2010 where id = '$D1'" >/dev/null
check "rider sees first name, van and checks (expired licence shows as not valid)" "Driver|EE-12|2010|t|f|t" "$(as $S5 "select first_name, coaster_number, driving_since, cnic_checked, licence_valid, police_checked from my_driver('$TODAY')" | tail -1)"
check "a student with no trip sees no driver" "0" "$(as $S7 "select count(*) from my_driver('$TODAY')" | tail -1)"
check "student accepts the ride rules" "INSERT 0 1" "$(as $S5 "insert into ride_agreements (student_id, version) values ('$S5', 1)" | tail -1)"
fails "can't accept for someone else" "$(as $S5 "insert into ride_agreements (student_id, version) values ('$S6', 1)")"
check "admins can see who accepted" "1" "$(as $A1 "select count(*) from ride_agreements" | tail -1)"

echo "--- Daily pickup and return times"
S8=50000000-0000-0000-0000-000000000018
TWS=$($P -c "select d - (extract(isodow from d)::int - 1) from (select '$TOMORROW'::date d) x")
TDAY=$($P -c "select to_char('$TOMORROW'::date, 'FMDay')")
TDOW=$($P -c "select extract(isodow from '$TOMORROW'::date)::int")
setcut() { $P -c "update app_settings set value = value || '{\"pickup_cutoff\": \"$1\", \"return_cutoff\": \"$2\", \"late_return_cutoff\": \"$3\", \"late_return_from\": \"14:00\"}' where key = 'operations'" >/dev/null; }
$P -c "insert into profiles (id, full_name, status) values ('$S8', 'Student Eight', 'active');
  insert into time_options (kind, time_value) values ('arrival', '07:30'), ('arrival', '09:00'), ('departure', '12:20'), ('departure', '15:00'), ('departure', '19:30');
  insert into time_options (kind, time_value, weekdays) values ('departure', '16:30', (select array_agg(d)::smallint[] from generate_series(1, 7) d where d <> $TDOW));
  insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_departure) values ('$S8', '$WEEKSTART', '$WEEKDAY', '07:30', '15:00');" >/dev/null
setcut 23:59 23:59 23:59
check "student picks tomorrow's pickup and return" "INSERT 0 1" "$(as $S8 "insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_departure) values ('$S8', '$TWS', '$TDAY', '07:30', '12:20')" | tail -1)"
as $S8 "update weekly_schedules set morning_departure = '09:00' where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'" >/dev/null
check "and changes it again before the cutoff (no once-a-day limit)" "UPDATE 1" "$(as $S8 "update weekly_schedules set morning_departure = '07:30' where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'" | tail -1)"
check "changes are counted for the office" "2" "$($P -c "select change_count from weekly_schedules where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'")"
fails "a time the office doesn't offer is refused" "$(as $S8 "update weekly_schedules set morning_departure = '08:00' where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'")"
fails "a time not offered on that weekday is refused" "$(as $S8 "update weekly_schedules set evening_departure = '16:30' where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'")"
fails "today's pickup can't be changed (closed last night)" "$(as $S8 "update weekly_schedules set morning_departure = '09:00' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'")"
$P -c "insert into profiles (id, full_name, status) values ('50000000-0000-0000-0000-000000000019', 'Student Nine', 'active')" >/dev/null
OUT=$(as 50000000-0000-0000-0000-000000000019 "insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure) values ('50000000-0000-0000-0000-000000000019', '$WEEKSTART', '$WEEKDAY', '07:30')")
check "a ride for today can't be added (pickup closed last night)" "yes" "$([[ "$OUT" == *"Pickup for this day closed"* ]] && echo yes || echo "$OUT")"
check "today's return can change before its cutoff" "UPDATE 1" "$(as $S8 "update weekly_schedules set evening_departure = '19:30' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'" | tail -1)"
setcut 23:59 00:00 23:59
check "after 10 AM, a later return can still move to another later time" "UPDATE 1" "$(as $S8 "update weekly_schedules set evening_departure = '15:00' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'" | tail -1)"
fails "but not to an early return (closed at 10 AM)" "$(as $S8 "update weekly_schedules set evening_departure = '12:20' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'")"
setcut 23:59 00:00 00:00
fails "after 1:20 PM, later returns are closed too" "$(as $S8 "update weekly_schedules set evening_departure = '19:30' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'")"
check "staff can still change anything" "UPDATE 1" "$(as $A1 "update weekly_schedules set morning_departure = '09:00', evening_departure = '12:20' where student_id = '$S8' and week_start = '$WEEKSTART' and day_of_week = '$WEEKDAY'" | tail -1)"
as $S8 "update weekly_schedules set day_of_week = 'Sunday', week_start = '2000-01-03' where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'" >/dev/null
check "a student can't move a ride to another day" "1" "$($P -c "select count(*) from weekly_schedules where student_id = '$S8' and week_start = '$TWS' and day_of_week = '$TDAY'")"
setcut 21:00 10:00 13:20

echo "--- Appeals the records settle (20261211000000_appeal_evidence)"
SX=50000000-0000-0000-0000-0000000000a1
$P -c "insert into profiles (id, full_name, status) values ('$SX', 'Student Appeals', 'active');
  insert into holidays (date, reason) values ('2025-03-03', 'Test holiday');
  insert into ride_skips (student_id, skip_date) values ('$SX', '2025-03-04');
  insert into seat_pauses (student_id, start_date, end_date) values ('$SX', '2025-03-05', '2025-03-06');
  insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure) values ('$SX', '2025-03-10', 'Monday', '07:30'), ('$SX', '2025-03-10', 'Tuesday', '07:30');
  insert into daily_assignments (student_id, assignment_date, driver_arrived_at) values ('$SX', '2025-03-10', '2025-03-10 07:45+05'), ('$SX', '2025-03-11', '2025-03-11 07:33+05');
  insert into student_strikes (student_id, strike_date, kind, points, auto) values
    ('$SX', '2025-03-03', 'no_show', 1, true), ('$SX', '2025-03-04', 'no_show', 1, true), ('$SX', '2025-03-05', 'late_cancel', 0.5, true),
    ('$SX', '2025-03-10', 'kept_waiting', 0.5, true), ('$SX', '2025-03-11', 'no_show', 1, true),
    ('$SX', '2025-03-04', 'other', 1, true), ('$SX', '2025-03-03', 'kept_waiting', 0.5, false);" >/dev/null
appeal() { # date, kind -> the function's answer
  local id; id=$($P -c "select id from student_strikes where student_id = '$SX' and strike_date = '$1' and kind = '$2'")
  as $SX "select appeal_strike('$id', 'Please check')" | tail -1
}
state() { $P -c "select status || '|' || coalesce(decision_note, '') from student_strikes where student_id = '$SX' and strike_date = '$1' and kind = '$2'"; }
check "no-service day: forgiven at once, says why" '{"note": "Checked automatically: that was a no-service day.", "status": "forgiven"}' "$(appeal 2025-03-03 no_show)"
check "the strike itself is forgiven with that note" "forgiven|Checked automatically: that was a no-service day." "$(state 2025-03-03 no_show)"
check "marked not riding: forgiven" "forgiven|Checked automatically: you had marked that day as not riding." "$(appeal 2025-03-04 no_show >/dev/null; state 2025-03-04 no_show)"
check "seat paused: late cancel forgiven" "forgiven|Checked automatically: your seat was paused that day." "$(appeal 2025-03-05 late_cancel >/dev/null; state 2025-03-05 late_cancel)"
check "van 15 min late: kept-waiting forgiven" "forgiven|Checked automatically: the van was more than 5 minutes late." "$(appeal 2025-03-10 kept_waiting >/dev/null; state 2025-03-10 kept_waiting)"
check "van 3 min late: goes to the office" '{"status": "appealed"}' "$(appeal 2025-03-11 no_show)"
check "and waits there" "appealed|" "$(state 2025-03-11 no_show)"
check "'other' strikes always go to the office" "appealed|" "$(appeal 2025-03-04 other >/dev/null; state 2025-03-04 other)"
check "strikes the office added always go to the office" "appealed|" "$(appeal 2025-03-03 kept_waiting >/dev/null; state 2025-03-03 kept_waiting)"
check "4 settled at once, 3 left for the office" "appealed:3|forgiven:4" "$($P -c "select string_agg(status || ':' || n, '|' order by status) from (select status, count(*) n from student_strikes where student_id = '$SX' group by status) x")"
fails "signed-out visitors can't appeal" "$($P -c "set role anon; select appeal_strike(gen_random_uuid(), 'Please check')" 2>&1)"

echo "--- Website visits (20261210000000_site_visits)"
V1=7a000000-0000-0000-0000-000000000001
anon() { $P -c "set role anon; $*" 2>&1; }
anon "select record_site_visit('home', '$V1'); select record_site_visit('home', '$V1'); select record_site_visit('signup', '$V1'); select record_site_visit('admin', '$V1')" >/dev/null
check "a visit counts once per step, unknown steps are ignored" "home|signup" "$($P -c "select string_agg(step, '|' order by step) from site_visits where visit_id = '$V1'")"
fails "visitors can't read visits" "$(anon "select count(*) from site_visits")"
fails "visitors can't write visits directly" "$(anon "insert into site_visits (visit_day, step, visit_id) values (current_date, 'home', gen_random_uuid())")"
check "students can't read visits" "0" "$(as $S1 "select count(*) from site_visits" | tail -1)"
check "staff can" "2" "$(as $A1 "select count(*) from site_visits" | tail -1)"

echo "--- App error log (20261212000000_app_errors)"
anon "select record_app_error('rider', 'Cannot read properties of undefined', '/dashboard', 'at x'); select record_app_error('rider', 'Cannot read properties of undefined', '/dashboard', 'at y')" >/dev/null
check "the same error the same day is counted on one row" "1|2|at y" "$($P -c "select count(*), sum(hits), max(last_stack) from app_errors")"
anon "select record_app_error('hacker', 'x'); select record_app_error('rider', '   ')" >/dev/null
check "unknown sources and empty messages are ignored" "1" "$($P -c "select count(*) from app_errors")"
anon "select record_app_error('site', repeat('a', 400), repeat('/p', 200), repeat('s', 3000))" >/dev/null
check "long fields are cut to size" "300|200|1500" "$($P -c "select char_length(message), char_length(last_path), char_length(last_stack) from app_errors where source = 'site'")"
as $S1 "select record_app_error('rider', 'Signed-in crash')" >/dev/null
check "a signed-in crash notes who saw it" "$S1" "$($P -c "select last_user from app_errors where message = 'Signed-in crash'")"
$P -c "select record_app_error('server', 'Flood ' || n) from generate_series(1, 250) n" >/dev/null
check "no more than 200 new rows a day" "200" "$($P -c "select count(*) from app_errors where error_day = (now() at time zone 'Asia/Karachi')::date")"
anon "select record_app_error('rider', 'Cannot read properties of undefined')" >/dev/null
check "but known errors still count up" "3" "$($P -c "select hits from app_errors where message = 'Cannot read properties of undefined'")"
$P -c "insert into app_errors (error_day, source, message) values ((now() at time zone 'Asia/Karachi')::date - 31, 'rider', 'Old one')" >/dev/null
$P -c "delete from app_errors where message like 'Flood %'" >/dev/null
anon "select record_app_error('admin', 'Fresh one')" >/dev/null
check "rows older than 30 days are cleared" "0" "$($P -c "select count(*) from app_errors where message = 'Old one'")"
fails "visitors can't read errors" "$(anon "select count(*) from app_errors")"
fails "visitors can't write errors directly" "$(anon "insert into app_errors (error_day, source, message) values (current_date, 'site', 'x')")"
check "students can't read errors" "0" "$(as $S1 "select count(*) from app_errors" | tail -1)"
check "students can't clear errors" "DELETE 0" "$(as $S1 "delete from app_errors" | tail -1)"
check "staff read them" "t" "$(as $A1 "select count(*) > 0 from app_errors" | tail -1)"
check "staff clear one" "DELETE 1" "$(as $A1 "delete from app_errors where message = 'Fresh one'" | tail -1)"

echo "--- One receipt per bank transaction (20261213000000_receipt_transaction_guard)"
PREV=$($P -c "select ('$MONTH'::date - interval '1 month')::date")
check "a new ID is fine" "INSERT 0 1" "$(as $S3 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S3', '$MONTH', 9500, 'QQ5000')" | tail -1)"
OUT=$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S2', '$PREV', 9500, 'qq-5000')")
check "another rider can't reuse it, however it's typed" "yes" "$([[ "$OUT" == *"already on another receipt"* ]] && echo yes || echo "$OUT")"
OUT=$(as $S3 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S3', '$PREV', 9500, 'QQ 5000')")
check "nor can the same rider for another month" "yes" "$([[ "$OUT" == *"already on another receipt"* ]] && echo yes || echo "$OUT")"
$P -c "update fee_receipts set status = 'rejected' where transaction_id = 'QQ5000'" >/dev/null
check "an ID from a rejected receipt can be used again" "INSERT 0 1" "$(as $S2 "insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id) values ('$S2', '$PREV', 9500, 'QQ 5000')" | tail -1)"

echo; echo "$pass passed, $fail failed"
