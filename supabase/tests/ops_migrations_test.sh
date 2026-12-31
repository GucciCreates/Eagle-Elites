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
fails "can't skip further ahead than anyone books" "$(as $S2 "insert into ride_skips (student_id, skip_date) values ('$S2', '$TODAY'::date + 320)")"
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
# Two days in tomorrow's month, never tomorrow itself: a day can only be cancelled once.
read -r EARLIER1 EARLIER2 <<<"$($P -c "select string_agg(d::text, ' ') from (select date_trunc('month', '$TOMORROW'::date)::date + n as d from generate_series(0, 2) n where date_trunc('month', '$TOMORROW'::date)::date + n <> '$TOMORROW'::date order by 1 limit 2) x")"
$P -c "insert into profiles (id, full_name, phone) values ('$S4', 'Student Four', '03000000004'), ('$S5', 'Student Five', '03000000005'), ('$S7', 'Student Seven', '03000000007');
  insert into daily_assignments (student_id, assignment_date, driver_id, coaster_id) values
  ('$S4', '$TODAY', '$D1', '$C1'), ('$S4', '$TODAY'::date - 1, '$D1', '$C1'), ('$S4', '$TODAY'::date - 2, '$D1', '$C1'), ('$S4', '$TODAY'::date - 3, '$D1', '$C1'),
  ('$S5', '$TODAY', '$D1', '$C1'), ('$S5', '$TOMORROW', '$D1', '$C1'), ('$S5', '$TODAY'::date - 1, '$D1', '$C1'), ('$S7', '$TOMORROW', '$D1', '$C1');
  insert into weekly_schedules values ('$S5', ('$TODAY'::date - 1) - (extract(isodow from '$TODAY'::date - 1)::int - 1), to_char('$TODAY'::date - 1, 'FMDay'), null, '07:30', '16:30');
  insert into student_strikes (student_id, strike_date, kind, points, note) values ('$S7', '$EARLIER1', 'late_cancel', 0, 'x'), ('$S7', '$EARLIER2', 'late_cancel', 0, 'x')" >/dev/null
# What a student has lost this far, in stored points (1 = 10 points off the score).
lost() { $P -c "select coalesce(sum(points) filter (where status <> 'forgiven'), 0) from student_strikes where student_id = '$1'"; }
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
check "two no-shows" "2|0" "$($P -c "select (select count(*) from student_strikes where student_id = '$S4' and kind = 'no_show'), (select count(*) from seat_pauses where student_id = '$S4')")"
as $D1 "update daily_assignments set attendance_status = 'absent' where student_id = '$S4' and assignment_date = '$TODAY'::date - 1" >/dev/null
check "a third no-show in a row doesn't pause the seat" "3|0" "$($P -c "select (select count(*) from student_strikes where student_id = '$S4' and kind = 'no_show'), (select count(*) from seat_pauses where student_id = '$S4')")"
check "points: three no-shows and a wait" "3.5" "$(lost "$S4")"
as $D1 "update daily_assignments set attendance_status = null where student_id = '$S4' and assignment_date = '$TODAY'::date - 1" >/dev/null
check "undo of a no-show gives those points back" "2.5" "$(lost "$S4")"

echo "--- Admin app v2: appeals"
NS=$($P -c "select id from student_strikes where student_id = '$S4' and strike_date = '$TODAY'::date - 3")
fails "appeal needs a reason" "$(as $S4 "select appeal_strike('$NS', ' ')")"
fails "can't appeal another student's strike" "$(as $S5 "select appeal_strike('$NS', 'I was there')")"
check "student appeals" "appealed" "$(as $S4 "select appeal_strike('$NS', 'I was sick, told the office')" >/dev/null; $P -c "select status from student_strikes where id = '$NS'")"
fails "only one appeal per strike" "$(as $S4 "select appeal_strike('$NS', 'Again')")"
check "a waiting appeal still counts" "2.5" "$(lost "$S4")"
check "students can't change strikes themselves" "UPDATE 0" "$(as $S4 "update student_strikes set status = 'forgiven'" | tail -1)"
check "admin forgives it" "1.5" "$(as $A1 "update student_strikes set status = 'forgiven', decided_by = '$A1', decided_at = now() where id = '$NS'" >/dev/null; lost "$S4")"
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
OUT=$(as 50000000-0000-0000-0000-000000000019 "insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_departure) values ('50000000-0000-0000-0000-000000000019', '$WEEKSTART', '$WEEKDAY', '07:30', '15:00')")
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
  insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_departure) values ('$SX', '2025-03-10', 'Monday', '07:30', '15:00'), ('$SX', '2025-03-10', 'Tuesday', '07:30', '15:00');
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

echo "--- Runs: the timetable (20261214000000_runs)"
# An earlier check re-applied an older update; put the newest rules back.
psql -d ops -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261214000000_runs.sql >/dev/null 2>&1
# …and the sector board over it, so every rule below is checked with its newer functions.
psql -d ops -q -v ON_ERROR_STOP=1 -f supabase/migrations/20261223000000_sector_board.sql >/dev/null 2>&1
$P -c "delete from holidays where date between '$TODAY' and '$TODAY'::date + 1; delete from van_locations; delete from trip_events where trip_date = '$TODAY'" >/dev/null
sid() { echo "5a000000-0000-0000-0000-0000000000$1"; }
RA=70000000-0000-0000-0000-0000000000a1; RB=70000000-0000-0000-0000-0000000000a2
PA=90000000-0000-0000-0000-0000000000a1; PB=90000000-0000-0000-0000-0000000000a2; PC=90000000-0000-0000-0000-0000000000a3
M1=a1000000-0000-0000-0000-000000000001; M2=a1000000-0000-0000-0000-000000000002; E1=a1000000-0000-0000-0000-000000000003; E2=a1000000-0000-0000-0000-000000000004
CS=c0000000-0000-0000-0000-0000000000a1; CB=c0000000-0000-0000-0000-0000000000a2
$P -c "insert into routes (id, name) values ('$RA', 'NUST'), ('$RB', 'FAST');
  insert into pickup_points (id, name) values ('$PA', 'G-10'), ('$PB', 'G-11'), ('$PC', 'F-10');
  insert into coasters (id, coaster_number, seat_capacity) values ('$CS', 'EE-SMALL', 2), ('$CB', 'EE-BIG', 10);
  insert into profiles (id, full_name, status, route_id, pickup_point_id, phone) values
    ('$(sid 01)', 'Run Ayesha', 'active', '$RA', '$PA', '0311'), ('$(sid 02)', 'Run Bilal', 'active', '$RA', '$PB', '0312'),
    ('$(sid 03)', 'Run Chand', 'active', '$RB', '$PB', '0313'), ('$(sid 04)', 'Run Dania', 'active', '$RA', '$PA', '0314'),
    ('$(sid 05)', 'Run Ejaz', 'active', '$RA', '$PC', '0315'), ('$(sid 06)', 'Run Farah', 'pending', '$RA', '$PA', '0316');" >/dev/null
check "office makes a run" "INSERT 0 1" "$(as $A2 "insert into runs (id, name, leg) values ('$M1', 'Morning 1', 'morning')" | tail -1)"
fails "accounts staff can't" "$(as $A3 "insert into runs (name, leg) values ('X', 'morning')")"
fails "students can't" "$(as $(sid 01) "insert into runs (name, leg) values ('X', 'morning')")"
fails "a morning stop needs a time" "$(as $A2 "insert into run_stops (run_id, kind, pickup_point_id) values ('$M1', 'stop', '$PA')")"
$P -c "insert into runs (id, name, leg) values ('$M2', 'Morning 2', 'morning'), ('$E1', 'Return 1', 'evening'), ('$E2', 'Return 2', 'evening');
  insert into run_stops (run_id, kind, pickup_point_id, route_id, position, stop_time) values
    ('$M1', 'stop', '$PA', null, 1, '07:10'), ('$M1', 'stop', '$PB', null, 2, '07:18'), ('$M1', 'stop', '$PC', null, 3, '07:26'), ('$M1', 'campus', null, '$RA', 4, null), ('$M1', 'campus', null, '$RB', 5, null),
    ('$M2', 'stop', '$PA', null, 1, '09:30'), ('$M2', 'stop', '$PB', null, 2, '09:38'), ('$M2', 'campus', null, '$RA', 3, null),
    ('$E1', 'campus', null, '$RA', 1, '15:30'), ('$E1', 'campus', null, '$RB', 2, '15:40'), ('$E1', 'stop', '$PB', null, 3, null), ('$E1', 'stop', '$PA', null, 4, null), ('$E1', 'stop', '$PC', null, 5, null),
    ('$E2', 'campus', null, '$RA', 1, '17:20'), ('$E2', 'stop', '$PA', null, 2, null), ('$E2', 'stop', '$PB', null, 3, null);" >/dev/null
fails "a gate on a return needs a time" "$($P -c "update run_stops set stop_time = null where run_id = '$E1' and route_id = '$RA'" 2>&1)"
fails "a morning run can't become a return" "$($P -c "update runs set leg = 'evening' where id = '$M1'" 2>&1)"
check "students read the timetable" "4" "$(as $(sid 01) "select count(*) from runs" | tail -1)"
fails "signed-out visitors don't" "$($P -c "set role anon; select count(*) from runs" 2>&1)"

echo "--- Runs: picking one"
setcut 23:59 23:59 23:59
pick() { as "$(sid "$1")" "insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_run_id) values ('$(sid "$1")', '$TWS', '$TDAY', $2, $3)"; }
sched() { $P -c "select morning_departure || '|' || evening_departure from weekly_schedules where student_id = '$(sid "$1")' and week_start = '$TWS' and day_of_week = '$TDAY'"; }
check "a student picks runs for tomorrow" "INSERT 0 1" "$(pick 01 "'$M1'" "'$E1'" | tail -1)"
check "and gets their own stop's time, and their gate's" "07:10:00|15:30:00" "$(sched 01)"
pick 02 "'$M1'" "'$E1'" >/dev/null; pick 03 "'$M1'" "'$E1'" >/dev/null
$P -c "insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_departure) values ('$(sid 04)', '$TWS', '$TDAY', '$M1', '15:00')" >/dev/null
check "a run one way and a plain time the other way" "07:10:00|15:00:00" "$(sched 04)"
check "another stop and campus on the same run get theirs" "07:18:00|15:40:00" "$(sched 03)"
fails "a run that doesn't serve your stop is refused" "$(pick 05 "'$M2'" null)"
fails "a run that doesn't go to your campus is refused" "$(as $(sid 03) "update weekly_schedules set morning_run_id = '$M2' where student_id = '$(sid 03)'")"
fails "a return can't be picked as a morning" "$(pick 05 "'$E1'" null)"
as $(sid 01) "update weekly_schedules set morning_departure = '03:00' where student_id = '$(sid 01)'" >/dev/null
check "a time the office doesn't offer still can't be typed in" "07:10:00|15:30:00" "$(sched 01)"
$P -c "update run_stops set stop_time = '07:20' where run_id = '$M1' and pickup_point_id = '$PB'" >/dev/null
check "the office moves a stop's time: coming days follow" "07:20:00" "$($P -c "select morning_departure from weekly_schedules where student_id = '$(sid 02)' and week_start = '$TWS' and day_of_week = '$TDAY'")"
check "and the run stays picked" "$M1" "$($P -c "select morning_run_id from weekly_schedules where student_id = '$(sid 02)' and week_start = '$TWS' and day_of_week = '$TDAY'")"

echo "--- Runs: publishing a day"
NONE='[]'
pub() { local places=${3:-$NONE}; as "$1" "select publish_runs('$TOMORROW', '$2'::jsonb, '$places'::jsonb)" | grep -vE '^(SET|CONTEXT)' | tail -1; }
trip() { printf '{"run_id":"%s","coaster_id":"%s","driver_id":"%s"}' "$1" "$2" "$3"; }
day() { $P -c "select coalesce(string_agg(p.full_name || ':' || coalesce(c.coaster_number, 'waiting') || ':' || r.status, ' ' order by p.full_name), '') from run_riders r join profiles p on p.id = r.student_id left join run_trips t on t.id = r.trip_id left join coasters c on c.id = t.coaster_id where r.run_date = '$1' and r.leg = '$2'"; }
V1=$(trip $M1 $CS $D1); V2=$(trip $M1 $CB $D2); V3=$(trip $E1 $CB $D1)
FORCE=$(printf '[{"student_id":"%s","run_id":"%s","coaster_id":"%s"}]' "$(sid 03)" $M1 $CS)
fails "accounts staff can't publish" "$(pub $A3 "[$V1]")"
fails "students can't publish" "$(pub $(sid 01) "[$V1]")"
check "more riders than seats: the rest wait for a van" '{"trips": 1, "riders": 2, "skipped": 0, "waiting": 5}' "$(pub $A2 "[$V1]")"
check "the first two have seats, the others wait" "Run Ayesha:EE-SMALL:booked Run Bilal:EE-SMALL:booked Run Chand:waiting:booked Run Dania:waiting:booked" "$(day "$TOMORROW" morning)"
fails "forcing more riders than seats is refused, and nothing changes" "$(pub $A2 "[$V1]" "$FORCE")"
check "a second, bigger van takes everyone waiting" '{"trips": 3, "riders": 7, "skipped": 0, "waiting": 0}' "$(pub $A2 "[$V1,$V2,$V3]")"
check "the old day list follows the morning van" "$D1|$CS|f|" "$($P -c "select driver_id, coaster_id, seat_confirmed, attendance_status from daily_assignments where student_id = '$(sid 01)' and assignment_date = '$TOMORROW'")"
check "publishing again changes nothing" '{"trips": 3, "riders": 7, "skipped": 0, "waiting": 0}' "$(pub $A2 "[$V1]")"

echo "--- Runs: the office saves one, and takes a van off"
save() { as "$1" "select save_run($2, '$3', 'morning', '{1,2,3,4,5,6,7}', true, '$4'::jsonb)" | grep -vE '^(SET|CONTEXT|PL/pgSQL|SQL statement)' | head -1; }
TWO=$(printf '[{"kind":"stop","place":"%s","time":"10:00"},{"kind":"stop","place":"%s","time":"10:08"},{"kind":"campus","place":"%s","time":null}]' $PA $PB $RA)
SWAP=$(printf '[{"kind":"stop","place":"%s","time":"10:01"},{"kind":"stop","place":"%s","time":"10:09"},{"kind":"campus","place":"%s","time":null}]' $PB $PC $RA)
fails "accounts staff can't save a run" "$(save $A3 null 'Morning 9' "$TWO")"
fails "students can't" "$(save $(sid 01) null 'Morning 9' "$TWO")"
M9=$(save $A2 null 'Morning 9' "$TWO")
check "a new run is saved with its stops in order" "2|1|10:00" "$($P -c "select count(*) filter (where kind = 'stop'), count(*) filter (where kind = 'campus'), to_char(min(stop_time), 'HH24:MI') from run_stops where run_id = '$M9'")"
save $A2 "'$M9'" 'Morning 9' "$SWAP" >/dev/null
check "a stop can be dropped, added and moved" "$PB,$PC" "$($P -c "select string_agg(pickup_point_id::text, ',' order by position) from run_stops where run_id = '$M9' and kind = 'stop'")"
fails "a stop without a time: refused" "$(save $A2 "'$M9'" 'Broken' "$(printf '[{"kind":"stop","place":"%s","time":null}]' $PA)")"
check "and the run stays as it was" "Morning 9|3" "$($P -c "select name, (select count(*) from run_stops where run_id = '$M9') from runs where id = '$M9'")"
# Next week's Sunday, never tomorrow: a run with a rider on a published day can't be deleted.
$P -c "insert into weekly_schedules (student_id, week_start, day_of_week, pickup_point_id, morning_run_id, evening_departure) select '$(sid 05)', '$TWS'::date + 7, 'Sunday', '$PB', '$M9', '15:00'" >/dev/null
BEFORE=$($P -c "select morning_departure from weekly_schedules where student_id = '$(sid 05)' and day_of_week = 'Sunday'")
$P -c "delete from runs where id = '$M9'" >/dev/null
check "a deleted run leaves its time behind, so the office can suggest another" "$BEFORE|" "$($P -c "select morning_departure, morning_run_id from weekly_schedules where student_id = '$(sid 05)' and day_of_week = 'Sunday'")"
$P -c "delete from weekly_schedules where student_id = '$(sid 05)'" >/dev/null
DROP=$($P -c "select jsonb_agg(id) from run_trips where run_id = '$M1' and run_date = '$TOMORROW' and coaster_id = '$CS'")
check "a van comes off: its riders move to the other van" '{"trips": 2, "riders": 7, "skipped": 0, "waiting": 0}' "$(as $A2 "select publish_runs('$TOMORROW', '[]', '[]', '$DROP'::jsonb)" | grep -vE '^(SET|CONTEXT)' | tail -1)"
check "and back on when it's added again" '{"trips": 3, "riders": 7, "skipped": 0, "waiting": 0}' "$(pub $A2 "[$V1]" "$(printf '[{"student_id":"%s","run_id":"%s","coaster_id":"%s"},{"student_id":"%s","run_id":"%s","coaster_id":"%s"}]' "$(sid 01)" $M1 $CS "$(sid 02)" $M1 $CS)")"
check "the nightly job (service role) may publish" '{"trips": 3, "riders": 7, "skipped": 0, "waiting": 0}' "$($P -c "set request.jwt.claims = '{\"role\": \"service_role\"}'; set role service_role; select publish_runs('$TOMORROW', '[$V1]')" 2>&1 | grep -v '^SET' | tail -1)"

echo "--- Runs: changes after publishing"
# Open until the last minute, so these pass in the evening too.
$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"23:59\"}' where key = 'operations'" >/dev/null
check "confirming on today's student screen reaches both rides" "2" "$(as $(sid 01) "update daily_assignments set seat_confirmed = true where student_id = '$(sid 01)' and assignment_date = '$TOMORROW'" >/dev/null; $P -c "select count(*) from run_riders where student_id = '$(sid 01)' and seat_confirmed and confirmed_at is not null")"
as $(sid 02) "insert into ride_skips (student_id, skip_date) values ('$(sid 02)', '$TOMORROW')" >/dev/null
check "not riding: the driver still sees them, crossed out" "skipped|skipped" "$($P -c "select string_agg(status, '|') from run_riders where student_id = '$(sid 02)'")"
check "and the old day list drops them" "0" "$($P -c "select count(*) from daily_assignments where student_id = '$(sid 02)' and assignment_date = '$TOMORROW'")"
as $(sid 02) "delete from ride_skips where student_id = '$(sid 02)'" >/dev/null
check "changed their mind: back in the same van" "EE-SMALL|booked" "$($P -c "select c.coaster_number, r.status from run_riders r join run_trips t on t.id = r.trip_id join coasters c on c.id = t.coaster_id where r.student_id = '$(sid 02)' and r.leg = 'morning'")"
as $(sid 01) "update weekly_schedules set evening_run_id = '$E2' where student_id = '$(sid 01)' and week_start = '$TWS' and day_of_week = '$TDAY'" >/dev/null
check "a return moved to a run with no van yet: waiting, to confirm again" "Return 2||f|17:20:00" "$($P -c "select n.name, r.trip_id, r.seat_confirmed, r.stop_time from run_riders r join runs n on n.id = r.run_id where r.student_id = '$(sid 01)' and r.leg = 'evening'")"
check "students see only their own rides" "2" "$(as $(sid 01) "select count(*) from run_riders" | tail -1)"
as $(sid 01) "update run_riders set status = 'boarded', trip_id = null, stop_time = '01:00' where student_id = '$(sid 01)'" >/dev/null
check "and can't mark themselves on board" "booked|booked" "$($P -c "select string_agg(status, '|') from run_riders where student_id = '$(sid 01)'")"

$P -c "update app_settings set value = value || '{\"skip_cutoff\": \"21:00\"}' where key = 'operations'" >/dev/null
echo "--- Runs: the driver's day"
$P -c "update weekly_schedules set morning_run_id = null, evening_run_id = null where student_id::text like '5a000000%'" >/dev/null
check "dropping a run takes the rider off the list" "0" "$($P -c "select count(*) from run_riders")"
$P -c "delete from run_trips;
  insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_run_id) select id, '$WEEKSTART', '$WEEKDAY', '$M1', '$E1' from profiles where id in ('$(sid 01)', '$(sid 02)', '$(sid 03)')
    on conflict (student_id, week_start, day_of_week) do update set morning_run_id = excluded.morning_run_id, evening_run_id = excluded.evening_run_id;
  insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_departure) values ('$(sid 04)', '$WEEKSTART', '$WEEKDAY', '$M2', '15:00');
  select publish_runs('$TODAY', '[{\"run_id\":\"$M1\",\"coaster_id\":\"$CB\",\"driver_id\":\"$D1\"},{\"run_id\":\"$M2\",\"coaster_id\":\"$CB\",\"driver_id\":\"$D1\"},{\"run_id\":\"$E1\",\"coaster_id\":\"$CB\",\"driver_id\":\"$D1\"}]')" >/dev/null
T1=$($P -c "select id from run_trips where run_id = '$M1' and run_date = '$TODAY'"); T2=$($P -c "select id from run_trips where run_id = '$M2' and run_date = '$TODAY'"); T3=$($P -c "select id from run_trips where run_id = '$E1' and run_date = '$TODAY'")
check "three runs in time order, with stops and riders" "Morning 1:5:3 Morning 2:3:1 Return 1:5:3" "$(as $D1 "select string_agg((t->>'name') || ':' || jsonb_array_length(t->'stops') || ':' || jsonb_array_length(t->'riders'), ' ' order by n) from jsonb_array_elements(driver_day('$TODAY')) with ordinality x(t, n)" | tail -1)"
check "a stop with nobody is still on the route" "F-10" "$(as $D1 "select s->>'name' from jsonb_array_elements(driver_day('$TODAY')->0->'stops') s where s->>'kind' = 'stop' and not exists (select 1 from jsonb_array_elements(driver_day('$TODAY')->0->'riders') r where r->>'pickup_point_id' = s->>'pickup_point_id')" | tail -1)"
check "another driver sees none of it" "[]" "$(as $D2 "select driver_day('$TODAY')" | tail -1)"
check "nor does a student" "[]" "$(as $(sid 01) "select driver_day('$TODAY')" | tail -1)"
tick() { as "$1" "update run_riders set $4 where student_id = '$(sid "$2")' and run_date = '$TODAY' and leg = '$3'" | tail -1; }
day1() { $P -c "select coalesce(attendance_status, 'none') || '|' || coalesce(late_cancel_reason, '') from daily_assignments where student_id = '$(sid "$1")' and assignment_date = '$TODAY'"; }
check "another driver can't tick" "UPDATE 0" "$(tick $D2 01 morning "status = 'boarded'")"
check "driver boards a rider" "UPDATE 1" "$(tick $D1 01 morning "status = 'boarded'")"
check "and the old day list says present" "present|" "$(day1 01)"
tick $D1 01 morning "stop_time = '01:00', seat_confirmed = true, trip_id = '$T3'" >/dev/null
check "the driver can't change anything else" "07:10:00|f|$T1" "$($P -c "select stop_time, seat_confirmed, trip_id from run_riders where student_id = '$(sid 01)' and leg = 'morning' and run_date = '$TODAY'")"
tick $D1 02 morning "status = 'missed'" >/dev/null
check "missed the morning: absent that day" "absent|" "$(day1 02)"
check "but still on the return list" "booked" "$($P -c "select status from run_riders where student_id = '$(sid 02)' and leg = 'evening' and run_date = '$TODAY'")"
tick $D1 02 evening "status = 'boarded'" >/dev/null
check "boarding the return doesn't change the morning" "absent|" "$(day1 02)"
tick $D1 02 morning "status = 'booked'" >/dev/null
check "undo" "none|" "$(day1 02)"
tick $D1 03 morning "status = 'told', told_reason = 'Phoned: ill'" >/dev/null
check "told the driver: recorded with the reason" "absent|Phoned: ill" "$(day1 03)"
tick $D1 01 evening "status = 'missed'" >/dev/null
check "missing the gate home is no absence" "present|" "$(day1 01)"
fails "can't drop off someone who never got on" "$(as $D1 "update run_riders set dropped_at = now() where student_id = '$(sid 03)' and leg = 'evening'")"
check "dropped off on the way home" "UPDATE 1" "$(tick $D1 02 evening "dropped_at = now()")"
$P -c "set session_replication_role = replica; update run_riders set run_date = '$TODAY'::date - 2 where student_id = '$(sid 04)'" >/dev/null
fails "older trips are closed" "$(as $D1 "update run_riders set status = 'boarded' where student_id = '$(sid 04)'")"
$P -c "set session_replication_role = replica; update run_riders set run_date = '$TODAY' where student_id = '$(sid 04)'" >/dev/null

echo "--- Runs: walk-ons"
find() { as "$1" "select coalesce(string_agg(full_name || ':' || campus || ':' || stop_name, ' '), 'none') from walk_on_search('$T1', '$2')" | tail -1; }
check "driver finds an active student by name" "Run Ejaz:NUST:F-10" "$(find $D1 ejaz)"
check "not with two letters" "none" "$(find $D1 ej)"
check "not someone who isn't active" "none" "$(find $D1 farah)"
check "not on another driver's trip" "none" "$(find $D2 ejaz)"
check "students can't search" "none" "$(find $(sid 01) ejaz)"
walk() { as "$1" "select add_walk_on('$2', '$(sid "$3")')"; }
# Since 20261223000000_sector_board.sql nobody can be added to another van.
fails "a student with nothing booked can't be added" "$(walk $D1 "$T1" 05)"
fails "nor one who belongs in another van" "$(walk $D1 "$T1" 04)"
check "they stay on their own list" "$T2|booked|f" "$($P -c "select trip_id, status, walk_on from run_riders where student_id = '$(sid 04)'")"
check "and nothing was added for the other" "0|0" "$($P -c "select (select count(*) from run_riders where student_id = '$(sid 05)'), (select count(*) from daily_assignments where student_id = '$(sid 05)' and assignment_date = '$TODAY')")"
their() { as "$1" "select coalesce(string_agg(full_name || ':' || state || ':' || coalesce(coaster_number, '-'), ' '), 'none') from find_their_van('$2', '$3')" | tail -1; }
check "the driver looks them up instead: another van" "Run Dania:other:EE-BIG" "$(their $D1 "$T1" dania)"
check "this van" "Run Ayesha:here:EE-BIG" "$(their $D1 "$T1" ayesha)"
check "nothing booked: the office decides" "Run Ejaz:none:-" "$(their $D1 "$T1" ejaz)"
check "not with two letters" "none" "$(their $D1 "$T1" ej)"
check "not on another driver's trip" "none" "$(their $D2 "$T1" ejaz)"
check "students can't look" "none" "$(their $(sid 01) "$T1" ejaz)"
check "on this van but said not riding" "Run Chand:off:EE-BIG" "$(their $D1 "$T1" chand)"
fails "not on another driver's van" "$(walk $D2 "$T1" 03)"
walk $D1 "$T1" 03 >/dev/null
check "they came after all: back on their own van" "boarded|t|$T1" "$($P -c "select status, walk_on, trip_id from run_riders where student_id = '$(sid 03)' and leg = 'morning'")"
as $D1 "select remove_walk_on((select id from run_riders where student_id = '$(sid 03)' and leg = 'morning'))" >/dev/null
check "undo" "told|f|$T1" "$($P -c "select status, walk_on, trip_id from run_riders where student_id = '$(sid 03)' and leg = 'morning'")"
$P -c "update coasters set seat_capacity = 2 where id = '$CB'" >/dev/null
$P -c "update run_riders set status = 'boarded' where trip_id = '$T1' and status = 'booked'" >/dev/null
fails "a full van takes no more" "$(walk $D1 "$T1" 03)"
$P -c "update coasters set seat_capacity = 10 where id = '$CB'" >/dev/null

echo "--- Runs: each run has its own start, finish and map"
rev() { $P -c "insert into trip_events (driver_id, trip_date, leg, kind, trip_id, route_id, created_at) values ('$D1', '$TODAY', '$2', '$3', '$1', $4, now() + interval '$5 seconds')" >/dev/null; }
loc() { as $D1 "insert into van_locations (driver_id, leg, latitude, longitude) values ('$D1', 'morning', 33.6, 73.0) on conflict (driver_id) do update set latitude = excluded.latitude"; }
fails "no location before any run starts" "$(loc)"
rev "$T1" morning on_the_way null 1
check "run 1 started" "t|f" "$($P -c "select started_at is not null, finished_at is not null from run_trips where id = '$T1'")"
loc >/dev/null
check "run 1's rider sees the van" "1" "$(as $(sid 01) "select count(*) from van_locations" | tail -1)"
check "run 2's rider doesn't" "0" "$(as $(sid 04) "select count(*) from van_locations" | tail -1)"
check "nor someone who said they're not coming" "0" "$(as $(sid 03) "select count(*) from van_locations" | tail -1)"
rev "$T1" morning campus "'$RA'" 2
check "reaching the first campus doesn't end the run" "t" "$($P -c "select finished_at is null from run_trips where id = '$T1'")"
rev "$T1" morning arrived null 3
check "run 1 finished: its location is gone" "0" "$($P -c "select count(*) from van_locations")"
check "run 2's rider isn't told that their van arrived" "0" "$(as $(sid 04) "select count(*) from trip_events" | tail -1)"
check "run 1's rider is" "3" "$(as $(sid 01) "select count(*) from trip_events where leg = 'morning'" | tail -1)"
fails "no location between runs" "$(loc)"
rev "$T2" morning on_the_way null 4; loc >/dev/null
check "run 2 starts: its rider sees the van, run 1's doesn't" "1|0" "$(as $(sid 04) "select count(*) from van_locations" | tail -1)|$(as $(sid 01) "select count(*) from van_locations" | tail -1)"
rev "$T1" morning arrived null 5
check "a late 'arrived' for run 1 leaves run 2 on the map" "1" "$($P -c "select count(*) from van_locations")"

check "each ride has its own driver card" "$($P -c "select split_part(full_name, ' ', 1) from drivers where id = '$D1'")|0" "$(as $(sid 01) "select first_name from my_run_driver('$T1')" | tail -1)|$(as $(sid 04) "select count(*) from my_run_driver('$T1')" | tail -1)"
fails "a van that has left can't be taken off its run" "$(as $A2 "select publish_runs('$TODAY', '[]', '[]', '[\"$T1\"]')")"

echo "--- Runs: van check"
$P -c "delete from vehicle_checks" >/dev/null
block() { as $D1 "select coalesce(trip_start_block('$T3'), 'ok')" | tail -1; }
vcheck() { as $D1 "insert into vehicle_checks (driver_id, coaster_id, check_date, fuel_ok, tyres_ok, lights_ok, brakes_ok, mirrors_horn_ok) values ('$D1', '$CB', '$TODAY', true, true, $2, $1, true) on conflict (driver_id, check_date) do update set brakes_ok = excluded.brakes_ok, lights_ok = excluded.lights_ok" | tail -1; }
check "no check yet" "no_check" "$(block)"
vcheck true false >/dev/null; check "a smaller fault doesn't hold the van" "ok" "$(block)"
vcheck false true >/dev/null; check "bad brakes do" "held" "$(block)"
vcheck true true >/dev/null; check "the driver can't tick it away" "held" "$(block)"
as $D1 "update vehicle_checks set cleared_at = now() where driver_id = '$D1'" >/dev/null; check "or clear it" "held" "$(block)"
as $A2 "update vehicle_checks set cleared_at = now(), cleared_note = 'Pads changed' where driver_id = '$D1'" >/dev/null
check "the office clears it, with a name" "ok|$A2" "$(block)|$($P -c "select cleared_by from vehicle_checks")"

echo "--- Runs: holidays, then undo of the whole update"
$P -c "update weekly_schedules set morning_run_id = '$M1' where student_id = '$(sid 01)' and week_start = '$TWS' and day_of_week = '$TDAY'; select publish_runs('$TOMORROW', '[$V1]')" >/dev/null
check "tomorrow has a run" "1|1" "$($P -c "select (select count(*) from run_trips where run_date = '$TOMORROW'), (select count(*) from run_riders where run_date = '$TOMORROW')")"
as $A2 "insert into holidays (date, reason) values ('$TOMORROW', 'Closed')" >/dev/null
check "a holiday clears it" "0|0" "$($P -c "select (select count(*) from run_trips where run_date = '$TOMORROW'), (select count(*) from run_riders where run_date = '$TOMORROW')")"
sqlfile() { psql -d ops -q -v ON_ERROR_STOP=1 -f "$1" 2>&1 | grep ERROR; }
check "the update can run twice" "" "$(sqlfile supabase/migrations/20261214000000_runs.sql)"
check "rides survive the second run" "t" "$($P -c "select count(*) > 0 from run_riders")"
KEEP=$($P -c "select count(*) from daily_assignments")
check "the sector board is undone first" "" "$(sqlfile supabase/rollback/20261223000000_sector_board_rollback.sql)"
check "the score is undone next" "" "$(sqlfile supabase/rollback/20261215000000_score_rollback.sql)"
check "the undo works" "" "$(sqlfile supabase/rollback/20261214000000_runs_rollback.sql)"
check "and keeps every day record" "$KEEP" "$($P -c "select count(*) from daily_assignments")"
check "the old driver flow still ticks" "UPDATE 1" "$(as $D1 "update daily_assignments set attendance_status = 'present' where student_id = '$S1' and assignment_date = '$TODAY'" | tail -1)"
check "and the update can be applied again" "" "$(sqlfile supabase/migrations/20261214000000_runs.sql)"
sqlfile supabase/migrations/20261215000000_score.sql
setcut 21:00 10:00 13:20

echo "--- Score: judged by the run's own stop time"
SS=50000000-0000-0000-0000-00000000e5c0; DAY=2025-04-07
slips() { $P -c "select coalesce(string_agg(kind || ':' || points || ':' || note, ','), 'none') from student_strikes where student_id = '$SS'"; }
board() { $P -c "delete from daily_assignments where student_id = '$SS'; delete from student_strikes where student_id = '$SS';
  insert into daily_assignments (student_id, assignment_date, driver_id, driver_arrived_at) values ('$SS', '$DAY', '$D1', ('$DAY $1')::timestamp at time zone 'Asia/Karachi');
  update daily_assignments set attendance_status = '$3', picked_up_at = ('$DAY $2')::timestamp at time zone 'Asia/Karachi' where student_id = '$SS'" >/dev/null; }
$P -c "insert into profiles (id, full_name) values ('$SS', 'Score Student'); insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_departure) values ('$SS', '$DAY', 'Monday', '07:30', '16:30')" >/dev/null
board 07:20 07:31 present; check "van 10 min early, on board on time: nothing lost" "none" "$(slips)"
board 07:20 07:38 present; check "van early, rider 8 min after their time" "kept_waiting:0.5:Van waited 8 min" "$(slips)"
board 07:32 07:40 present; check "van on time, rider 8 min after it" "kept_waiting:0.5:Van waited 8 min" "$(slips)"
board 07:40 07:50 present; check "van 10 min late: nothing lost" "none" "$(slips)"
$P -c "insert into runs (id, name, leg) values ('$SS', 'Score run', 'morning');
  insert into run_trips (id, run_id, run_date, leg, name, driver_id, driver_name) values ('$SS', '$SS', '$DAY', 'morning', 'Score run', '$D1', 'D');
  insert into run_riders (student_id, run_date, leg, run_id, trip_id, stop_time) values ('$SS', '$DAY', 'morning', '$SS', '$SS', '09:20')" >/dev/null
ride() { $P -c "update run_riders set status = 'booked', van_arrived_at = null, boarded_at = null where student_id = '$SS'; delete from student_strikes where student_id = '$SS';
  update run_riders set van_arrived_at = ('$DAY $1')::timestamp at time zone 'Asia/Karachi' where student_id = '$SS';
  update run_riders set status = '$3', marked_at = ('$DAY $2')::timestamp at time zone 'Asia/Karachi', boarded_at = ('$DAY $2')::timestamp at time zone 'Asia/Karachi' where student_id = '$SS'" >/dev/null; }
ride 09:22 09:30 boarded; check "a 9:20 run is judged by 9:20, not the old 7:30" "kept_waiting:0.5:Van waited 8 min" "$(slips)"
ride 09:22 09:26 missed; check "not at the stop on a run" "no_show:1.0:Not at the stop" "$(slips)"
check "students can't ask when others are due" "t" "$($P -c "select not has_function_privilege('authenticated', 'ride_due(uuid, date)', 'execute')")"

echo "--- Score: undo and repeat"
words() { $P -c "select (pg_get_functiondef('late_cancel_ride(date, text)'::regprocedure) like '%with no strike%')::text || '|' || (pg_get_functiondef('appeal_strike(uuid, text)'::regprocedure) like '%This strike can%')::text"; }
KEEP=$($P -c "select count(*) from student_strikes")
check "students no longer read about strikes" "false|false" "$(words)"
check "the update can run twice" "" "$(sqlfile supabase/migrations/20261215000000_score.sql)"
check "the undo works" "" "$(sqlfile supabase/rollback/20261215000000_score_rollback.sql)"
check "and brings the old wording and points back" "true|true|$KEEP" "$(words)|$($P -c "select count(*) from student_strikes where student_strike_points(student_id) is not null")"
check "and the update can be applied again" "" "$(sqlfile supabase/migrations/20261215000000_score.sql)"

echo "--- Stops the office manages"
PN=90000000-0000-0000-0000-0000000000b1; USED=90000000-0000-0000-0000-000000000001
check "the owner adds a stop" "INSERT 0 1" "$(as $A1 "insert into pickup_points (id, name) values ('$PN', 'E-11 Markaz')" | tail -1)"
check "a new stop is visible" "t" "$($P -c "select active from pickup_points where id = '$PN'")"
fails "accounts staff can't add stops" "$(as $A3 "insert into pickup_points (name) values ('Somewhere')")"
fails "a stop needs a name" "$(as $A1 "insert into pickup_points (name) values ('   ')")"
check "operations staff rename and hide a stop" "UPDATE 1" "$(as $A2 "update pickup_points set name = 'E-11 Markaz, gate 2', active = false where id = '$PN'" | tail -1)"
check "accounts staff can't change stops" "UPDATE 0" "$(as $A3 "update pickup_points set name = 'X' where id = '$PN'" | tail -1)"
check "students can't change stops" "UPDATE 0" "$(as $S1 "update pickup_points set name = 'X' where id = '$PN'" | tail -1)"
check "everyone can still read stops" "1" "$(as $S1 "select count(*) from pickup_points where id = '$PN'" | tail -1)"
fails "a stop riders use can't be deleted" "$(as $A1 "delete from pickup_points where id = '$USED'")"
check "it is still there" "1" "$($P -c "select count(*) from pickup_points where id = '$USED'")"
check "students can't delete stops" "DELETE 0" "$(as $S1 "delete from pickup_points where id = '$PN'" | tail -1)"
check "an unused stop can be deleted" "DELETE 1" "$(as $A1 "delete from pickup_points where id = '$PN'" | tail -1)"
check "the stop update can run twice" "" "$(sqlfile supabase/migrations/20261216000000_stop_setup.sql)"
check "its undo works" "" "$(sqlfile supabase/rollback/20261216000000_stop_setup_rollback.sql)"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261216000000_stop_setup.sql)"

echo "--- Fees month by month"
check "the own-dates update is undone first" "" "$(sqlfile supabase/rollback/20261221000000_cnic_and_own_fee_dates_rollback.sql)"
THISM=$($P -c "select date_trunc('month', (now() at time zone 'Asia/Karachi')::date)::date")
LASTM=$($P -c "select (date_trunc('month', (now() at time zone 'Asia/Karachi')::date) - interval '1 month')::date")
RT=70000000-0000-0000-0000-0000000000f1
F1=f0000000-0000-0000-0000-000000000001; F2=f0000000-0000-0000-0000-000000000002; F3=f0000000-0000-0000-0000-000000000003; F4=f0000000-0000-0000-0000-000000000004
$P -c "insert into routes (id, name, price) values ('$RT', 'Fee route', 9500);
  insert into profiles (id, full_name, route_id, fee_status, wants_ac) values
    ('$F1', 'Paid this month', '$RT', 'paid', false), ('$F2', 'Paid last month', '$RT', 'paid', false),
    ('$F3', 'Paid ahead', '$RT', 'unpaid', true), ('$F4', 'AC rider', '$RT', 'unpaid', true);
  insert into fee_payments (student_id, fee_month, amount) values ('$F1', '$THISM', 9500), ('$F2', '$LASTM', 9500);
  insert into fee_receipts (student_id, fee_month, amount_pkr, transaction_id, status, reviewed_at) values ('$F3', '$THISM', 10000, 'TXFEE1', 'accepted', now());
  delete from app_settings where key = 'fee_rollover';
  drop trigger if exists record_profile_fee_payment on profiles;
  create trigger record_profile_fee_payment after update of fee_status on profiles for each row execute function record_profile_fee_payment();" >/dev/null
fails "students can't start the monthly reset" "$(as $S1 "select roll_fee_month()")"
fails "staff can't either (the server does it)" "$(as $A1 "select roll_fee_month()")"
$P -c "select roll_fee_month()" >/dev/null
fee() { $P -c "select string_agg(p.fee_status || ':' || coalesce(f.amount::text, '-'), ',' order by p.id) from profiles p left join fee_payments f on f.student_id = p.id and f.fee_month = '$THISM' where p.id in ('$F1', '$F2', '$F3', '$F4')"; }
check "a new month: paid stays paid only with a payment, a receipt paid ahead counts" "paid:9500,unpaid:-,paid:10000,unpaid:-" "$(fee)"
check "the reset runs once a month" "true" "$($P -c "select roll_fee_month() ->> 'already'")"
$P -c "update profiles set fee_status = 'unpaid' where id = '$F1'" >/dev/null
$P -c "select roll_fee_month()" >/dev/null
check "and leaves the office's later changes alone" "unpaid" "$($P -c "select fee_status from profiles where id = '$F1'")"
$P -c "update profiles set fee_status = 'paid' where id = '$F4'" >/dev/null
check "marking an AC rider paid records route price plus AC" "10000" "$($P -c "select amount from fee_payments where student_id = '$F4' and fee_month = '$THISM'")"
$P -c "update fee_payments set amount = 7000 where student_id = '$F4' and fee_month = '$THISM'; update profiles set fee_status = 'paid' where id = '$F4'" >/dev/null
check "a recorded payment is never overwritten" "7000" "$($P -c "select amount from fee_payments where student_id = '$F4' and fee_month = '$THISM'")"
check "operations staff can't see fee receipts" "0" "$(as $A2 "select count(*) from fee_receipts" | tail -1)"
check "accounts staff can" "t" "$(as $A3 "select count(*) > 0 from fee_receipts" | tail -1)"
check "students still see their own" "1" "$(as $F3 "select count(*) from fee_receipts" | tail -1)"
check "operations staff can't decide receipts" "UPDATE 0" "$(as $A2 "update fee_receipts set status = 'rejected' where student_id = '$F3'" | tail -1)"
check "the fee update can run twice" "" "$(sqlfile supabase/migrations/20261217000000_fees_and_roles.sql)"
check "its undo works" "" "$(sqlfile supabase/rollback/20261217000000_fees_and_roles_rollback.sql)"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261217000000_fees_and_roles.sql)"

echo "--- Fees on each student's own date"
check "the own-dates update applies" "" "$(sqlfile supabase/migrations/20261221000000_cnic_and_own_fee_dates.sql)"
day() { $P -c "select ('$TODAY'::date + ($1))::date"; }
NEXTM=$($P -c "select ('$THISM'::date + interval '1 month')::date")
check "students already riding keep the 1st" "$THISM $NEXTM paid" "$($P -c "select fee_start_date || ' ' || fee_due_date || ' ' || fee_status from profiles where id = '$F3'")"
check "month-end dates: the 31st falls on the last day, then back" "2027-02-28 2027-03-31 2027-04-30" "$($P -c "select fee_day_in('2027-01-31', '2027-02-01') || ' ' || fee_day_in('2027-01-31', '2027-03-01') || ' ' || fee_day_in('2027-01-31', '2027-04-01')")"
G1=e0000000-0000-0000-0000-000000000001; G2=e0000000-0000-0000-0000-000000000002; G3=e0000000-0000-0000-0000-000000000003; G4=e0000000-0000-0000-0000-000000000004; G5=e0000000-0000-0000-0000-000000000005
$P -c "insert into profiles (id, full_name, status, route_id, requested_route_id, wants_ac) values
  ('$G1', 'Own date', 'pending', '$RT', '$RT', false), ('$G2', 'Two behind', 'pending', '$RT', '$RT', false), ('$G3', 'New one', 'incomplete', null, null, false), ('$G4', 'Copycat', 'incomplete', null, null, false), ('$G5', 'Next in line', 'incomplete', null, null, false)" >/dev/null
fees() { $P -c "select fee_start_date || ' ' || fee_due_date || ' ' || fee_status from profiles where id = '$1'"; }
plus() { $P -c "select fee_day_in('$1'::date, (date_trunc('month', '$1'::date::timestamp) + interval '$2 month')::date)"; }
holds() { $P -c "select string_agg(start_date || '>' || end_date || ':' || office_hold, ',') from seat_pauses where student_id = '$1' and office_hold is not null and end_date >= '$TODAY'"; }
D2A=$(day "-2")
check "operations staff approve with a start date" "UPDATE 1" "$(as $A2 "update profiles set status = 'active', fee_start_date = '$D2A' where id = '$G1'" | tail -1)"
check "the first payment is due on that day" "$D2A $D2A unpaid" "$(fees $G1)"
fails "operations staff can't record payments" "$(as $A2 "select record_fee_payment('$G1')")"
fails "students can't either" "$(as $G1 "select record_fee_payment('$G1')")"
check "students can't move their own dates" "$D2A $D2A unpaid" "$(as $G1 "update profiles set fee_due_date = '2030-01-01', fee_start_date = '2030-01-01', fee_status = 'paid' where id = '$G1'" >/dev/null; fees $G1)"
check "accounts staff record it; the next date is one month on" "$(plus $D2A 1)" "$(as $A3 "select record_fee_payment('$G1')" | tail -1)"
check "paid late, still the same day of the month" "$D2A $(plus $D2A 1) paid" "$(fees $G1)"
check "the payment is the route price, dated today" "9500 $TODAY $D2A" "$($P -c "select amount || ' ' || paid_on || ' ' || period_start from fee_payments where student_id = '$G1'")"
check "paying ahead moves it another month, with the amount given" "$(plus $D2A 2)" "$(as $A3 "select record_fee_payment('$G1', 9000)" | tail -1)"
check "students see their own payments" "2" "$(as $G1 "select count(*) from fee_payments" | tail -1)"
check "and nobody else's" "0" "$(as $G2 "select count(*) from fee_payments" | tail -1)"
BACK=$(day "-40")
as $A1 "update profiles set status = 'active', fee_start_date = '$BACK' where id = '$G2'" >/dev/null
check "accounts staff give more time" "UPDATE 1" "$(as $A3 "update profiles set fee_extended_until = '$TOMORROW' where id = '$G2'" | tail -1)"
fails "operations staff can't" "$(as $A2 "update profiles set fee_extended_until = '$TODAY' where id = '$G2'")"
fails "operations staff can't move a riding student's fee date" "$(as $A2 "update profiles set fee_start_date = '$TODAY' where id = '$G2'")"
fails "rides can't be paused when nothing is due" "$(as $A3 "select pause_rides_for_fee('$G1')")"
fails "students can't pause others" "$(as $G1 "select pause_rides_for_fee('$G2')")"
check "the office pauses rides from tomorrow" "$TOMORROW" "$(as $A3 "select pause_rides_for_fee('$G2')" | tail -1)"
check "the plan leaves them out from tomorrow, not today" "false true" "$($P -c "select is_day_off('$G2', '$TODAY') || ' ' || is_day_off('$G2', '$TOMORROW')")"
fails "only once" "$(as $A3 "select pause_rides_for_fee('$G2')")"
fails "the student can't remove it" "$(as $G2 "delete from seat_pauses where student_id = '$G2'")"
fails "or end it early" "$(as $G2 "update seat_pauses set end_date = '$TOMORROW' where student_id = '$G2'")"
as $A3 "select record_fee_payment('$G2')" >/dev/null
check "one of two months paid: still paused" "$TOMORROW>$(day 121):fee" "$(holds $G2)"
check "and more time is cleared" "t" "$($P -c "select fee_extended_until is null from profiles where id = '$G2'")"
as $A3 "select record_fee_payment('$G2')" >/dev/null
check "all paid: rides start again by themselves" "" "$(holds $G2)"
check "a due day that arrives turns paid into unpaid" "unpaid" "$($P -c "update profiles set fee_due_date = '$TOMORROW' where id = '$G1'; update profiles set fee_status = 'paid', fee_due_date = fee_due_date where id = '$G1'; alter table profiles disable trigger profiles_fee_due_date_guard; update profiles set fee_due_date = '$TODAY' where id = '$G1'; alter table profiles enable trigger profiles_fee_due_date_guard; select refresh_fee_status() is null; select fee_status from profiles where id = '$G1'" | tail -1)"
fails "students can't run the daily check" "$(as $G1 "select refresh_fee_status()")"
$P -c "insert into fee_receipts (id, student_id, fee_month, amount_pkr, transaction_id) values ('0f000000-0000-0000-0000-000000000001', '$F2', '$THISM', 9500, 'OWNDATE1')" >/dev/null
as $A3 "update fee_receipts set status = 'accepted' where id = '0f000000-0000-0000-0000-000000000001'" >/dev/null
check "accepting a receipt records it and moves the date" "$THISM $NEXTM paid" "$(fees $F2)"
cash() { echo "insert into fee_receipts (student_id, fee_month, amount_pkr, method, paid_to, paid_on) values ('$G4', '$THISM', 9500, 'cash', $1, $2)"; }
fails "cash needs who took it" "$(as $G4 "$(cash NULL "'$TODAY'")")"
fails "and the date it was paid" "$(as $G4 "$(cash "'Ahmed Raza'" NULL)")"
fails "which can't be in the future" "$(as $G4 "$(cash "'Ahmed Raza'" "'$TOMORROW'")")"
fails "online needs a transaction ID" "$(as $G4 "insert into fee_receipts (student_id, fee_month, amount_pkr) values ('$G4', '$THISM', 9500)")"
check "a cash payment can be sent" "INSERT 0 1" "$(as $G4 "$(cash "'Ahmed Raza'" "'$(day -2)'")" | tail -1)"
as $A3 "update fee_receipts set status = 'accepted' where student_id = '$G4'" >/dev/null
check "accepted cash counts on the day it was paid" "$(day -2)" "$($P -c "select paid_on from fee_payments where student_id = '$G4'")"
$P -c "delete from fee_payments where student_id = '$G4'; delete from fee_receipts where student_id = '$G4'" >/dev/null
check "removing a payment makes it due again" "$THISM $THISM unpaid" "$($P -c "delete from fee_payments where student_id = '$F2' and fee_month = '$THISM'" >/dev/null; fees $F2)"
check "marking paid by hand still works" "$THISM $NEXTM paid" "$($P -c "update profiles set fee_status = 'paid' where id = '$F2'" >/dev/null; fees $F2)"

echo "--- Sign-up with CNIC photos"
onb() { as "$1" "update profiles set $2 where id = '$1'" | tail -1; }
onb $G3 "gender = 'female', guardian_name = 'Ahmed Khan', guardian_relation = 'Father', guardian_phone = '+923001234567', requested_route_id = '$RT'" >/dev/null
fails "a CNIC has 13 digits" "$(as $G3 "select save_cnic('12345')")"
check "the CNIC is tidied up" "61101-1234567-1" "$(as $G3 "select save_cnic('6110112345671')" | tail -1)"
fails "one account per CNIC" "$(as $G4 "select save_cnic('61101-1234567-1')")"
fails "no photos before the details are sent" "$(as $G3 "select submit_document('cnic_front', '$G3/a.jpg')")"
onb $G3 "status = 'payment_pending'" >/dev/null
check "the first payment has no reservation fee" "9500" "$($P -c "select amount_due from profiles where id = '$G3'")"
onb $G3 "wants_ac = true" >/dev/null
check "choosing AC adds 500" "10000" "$($P -c "select amount_due from profiles where id = '$G3'")"
fails "students can't skip the photos" "$(as $G3 "update profiles set status = 'pending' where id = '$G3'")"
fails "a photo must be the student's own" "$(as $G3 "select submit_document('cnic_front', '$G4/a.jpg')")"
send() { as $G3 "select submit_document('$1', '$G3/$1-$2.jpg')" | tail -1; }
$P -c "update routes set seat_capacity = (select seats_taken from route_availability() where route_id = '$RT') + 1 where id = '$RT'" >/dev/null
send cnic_front 1 >/dev/null; send cnic_back 1 >/dev/null; send uni_card 1 >/dev/null
check "three of four: still the student's turn" "payment_pending" "$(send guardian_front 1)"
check "the last one sends it to the office" "pending" "$(send guardian_back 1)"
check "and holds the last seat" "0 false" "$($P -c "select a.seats_left || ' ' || p.waitlisted from route_availability() a, profiles p where a.route_id = '$RT' and p.id = '$G3'")"
check "drivers can't see CNICs" "0" "$(as $D1 "select (select count(*) from student_cnics) + (select count(*) from student_documents)" | tail -1)"
check "nor accounts staff" "0" "$(as $A3 "select (select count(*) from student_cnics) + (select count(*) from student_documents)" | tail -1)"
check "nor other students" "0" "$(as $G4 "select (select count(*) from student_cnics) + (select count(*) from student_documents)" | tail -1)"
check "operations staff can" "1 5" "$(as $A2 "select (select count(*) from student_cnics) || ' ' || (select count(*) from student_documents)" | tail -1)"
fails "nobody writes photos around the rules" "$(as $G3 "update student_documents set status = 'accepted'")"
DOC=$($P -c "select id from student_documents where student_id = '$G3' and kind = 'cnic_back'")
APPLIED=$($P -c "select applied_at from profiles where id = '$G3'")
fails "students can't check photos" "$(as $G3 "select review_document('$DOC', '$G3/cnic_back-1.jpg', true)")"
fails "asking again needs a reason" "$(as $A2 "select review_document('$DOC', '$G3/cnic_back-1.jpg', false, '')")"
check "the office asks for one photo again" "payment_pending" "$(as $A2 "select review_document('$DOC', '$G3/cnic_back-1.jpg', false, 'Too blurry')" | tail -1)"
check "the seat is still held" "0" "$($P -c "select seats_left from route_availability() where route_id = '$RT'")"
check "a new photo sends it back, same place in the queue" "pending t false" "$(send cnic_back 2) $($P -c "select (applied_at = '$APPLIED') || ' ' || waitlisted from profiles where id = '$G3'" | sed 's/^true/t/')"
fails "the old photo can't be judged any more" "$(as $A2 "select review_document('$DOC', '$G3/cnic_back-1.jpg', true)")"
onb $G5 "gender = 'male', guardian_name = 'B', guardian_relation = 'Father', guardian_phone = '1', requested_route_id = '$RT'" >/dev/null
as $G5 "select save_cnic('6110100000002')" >/dev/null; onb $G5 "status = 'payment_pending'" >/dev/null
for k in cnic_front cnic_back guardian_front guardian_back; do as $G5 "select submit_document('$k', '$G5/$k.jpg')" >/dev/null; done
check "a full route puts the next one on the waitlist" "pending true" "$($P -c "select status || ' ' || waitlisted from profiles where id = '$G5'")"
as $A1 "update profiles set status = 'rejected', rejected_reason = 'Wrong name' where id = '$G5'" >/dev/null
onb $G5 "guardian_name = 'Bilal', status = 'payment_pending'" >/dev/null
check "fixing the details after a rejection sends it again" "pending 1" "$($P -c "select status || ' ' || resubmission_count from profiles where id = '$G5'")"
START=$(day 5)
as $A2 "update profiles set status = 'active', route_id = '$RT', approved_at = now(), fee_start_date = '$START' where id = '$G3'" >/dev/null
check "approved: every photo counts as accepted" "5" "$($P -c "select count(*) from student_documents where student_id = '$G3' and status = 'accepted'")"
check "rides open on the first day, not before" "$TODAY>$(day 4):start" "$(holds $G3)"
check "a later start moves the opening day" "$TODAY>$(day 6):start" "$(as $A1 "update profiles set fee_start_date = '$(day 7)' where id = '$G3'" >/dev/null; holds $G3)"
check "paying before the first day works" "$(plus $(day 7) 1)" "$(as $A3 "select record_fee_payment('$G3')" | tail -1)"
check "Female / Male can't be changed afterwards" "female" "$(onb $G3 "gender = 'male', wants_ac = false" >/dev/null; $P -c "select gender from profiles where id = '$G3' and wants_ac")"
check "an existing student can choose once" "male" "$(onb $G1 "gender = 'male'" >/dev/null; onb $G1 "gender = 'female'" >/dev/null; $P -c "select gender from profiles where id = '$G1'")"
$P -c "update profiles set gender = 'female' where id = '$S2'" >/dev/null
check "drivers see the tag" "t" "$($P -c "insert into daily_assignments (student_id, assignment_date, driver_id) values ('$S2', '$TODAY'::date + 40, '$D1')" >/dev/null; as $D1 "select bool_and(gender = 'female') from driver_trip_stops('$TODAY'::date + 40)" | tail -1)"
check "the own-dates update can run twice" "" "$(sqlfile supabase/migrations/20261221000000_cnic_and_own_fee_dates.sql)"
check "nothing changes the second time" "$(day 7) $(plus $(day 7) 1) paid" "$(fees $G3)"
check "its undo works" "" "$(sqlfile supabase/rollback/20261221000000_cnic_and_own_fee_dates_rollback.sql)"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261221000000_cnic_and_own_fee_dates.sql)"

echo "--- Longer bookings"
check "the longer-bookings update can run twice" "" "$(sqlfile supabase/migrations/20261222000000_longer_bookings.sql)"
L1=fb000000-0000-0000-0000-000000000001; L2=fb000000-0000-0000-0000-000000000002; L3=fb000000-0000-0000-0000-000000000003; L4=fb000000-0000-0000-0000-000000000004
LR=70000000-0000-0000-0000-0000000000b9; LP=90000000-0000-0000-0000-0000000000b9; LP2=90000000-0000-0000-0000-0000000000ba; LC=c0000000-0000-0000-0000-0000000000b9
$P -c "insert into routes (id, name, price) values ('$LR', 'Route Long', 9000);
  insert into pickup_points (id, name, route_id) values ('$LP', 'Long Stop', '$LR'), ('$LP2', 'Other Stop', '$LR');
  insert into coasters (id, coaster_number, seat_capacity) values ('$LC', 'EE-TINY', 2);
  insert into profiles (id, full_name, status, route_id, pickup_point_id, institution, fee_start_date, fee_due_date) values
    ('$L1', 'Long One', 'active', '$LR', '$LP', 'Long University', '$(day -30)', '$(day 20)'), ('$L2', 'Long Two', 'active', '$LR', '$LP', ' long  UNIVERSITY', '$(day -30)', '$(day 20)'),
    ('$L3', 'Long Three', 'active', '$LR', '$LP', 'Long University', '$(day 10)', '$(day 10)'), ('$L4', 'Long Four', 'active', '$LR', '$LP', 'Other University', '$(day -30)', '$(day 20)');
  update profiles set user_type = 'faculty' where id = '$L4'" >/dev/null
newrun() { as $A2 "select save_run(null, '$1', '$2', null, true, '[{\"kind\":\"stop\",\"place\":\"$LP\",\"time\":$3},{\"kind\":\"campus\",\"place\":\"$LR\",\"time\":$4}]'::jsonb)" | grep -vE '^(SET|CONTEXT|PL/pgSQL|SQL statement)' | head -1; }
LM=$(newrun 'Long Morning' morning '"07:10"' null); LM2=$(newrun 'Long Morning 2' morning '"08:40"' null); LE=$(newrun 'Long Return' evening null '"16:30"')
one() { printf '{"pickup_point_id":"%s","morning_run_id":"%s","evening_run_id":"%s"}' "$LP" "${1:-$LM}" "$LE"; }
every() { local out=""; for d in $1; do out="$out,\"$d\":$(one $2)"; done; echo "{${out:1}}"; }
book() { as $1 "select book_rides('$2', '$3', '$4'::jsonb, ${5:-false}, ${6:-false})" 2>&1 | grep -vE '^(SET|CONTEXT|PL/pgSQL|SQL statement|PERFORM)' | head -1; }
field() { $P -c "select '$1'::jsonb ->> '$2'"; }
count() { $P -c "select count(*) from weekly_schedules where student_id = '$1' and schedule_row_date(week_start, day_of_week) >= '$(day 2)' ${2:+and $2}"; }
wd() { $P -c "select extract(isodow from '$1'::date)::int"; }
days() { $P -c "select count(*) from generate_series('$1'::date, '$2'::date, interval '1 day') d where extract(isodow from d) = any (array[$3])"; }
WEEK="1 2 3 4 5 6 7"; FROM=$(day 2); $P -c "delete from holidays where date >= '$TODAY'" >/dev/null

PREVIEW=$(book $L1 month $FROM "$(every "$WEEK")" true)
MONTH_END=$($P -c "select ('$FROM'::date + interval '1 month')::date - 1")
check "a month runs from the chosen day to the day before, a month later" "$FROM $MONTH_END" "$(field "$PREVIEW" from) $(field "$PREVIEW" to)"
check "looking first changes nothing" "0" "$(count $L1)"
check "booking it makes one row a day" "$(days $FROM $MONTH_END 1,2,3,4,5,6,7)" "$(book $L1 month $FROM "$(every "$WEEK")" >/dev/null; count $L1)"
check "with the times of the run" "07:10:00 16:30:00 f" "$($P -c "select distinct morning_departure || ' ' || evening_departure || ' ' || left(by_hand::text, 1) from weekly_schedules where student_id = '$L1'")"
check "and students can see their booking" "month" "$(as $L1 "select kind from ride_bookings" | tail -1)"
check "nobody else's" "0" "$(as $L2 "select count(*) from ride_bookings where student_id = '$L1'" | tail -1)"
fails "no writing bookings around the rules" "$(as $L1 "insert into ride_bookings (student_id, kind, starts_on, ends_on, days) values ('$L1', 'month', '$FROM', '$FROM', '{}')")"
fails "nor taking rows away" "$(as $L1 "select drop_ride_day('$L1', '$FROM')")"
fails "a booking needs at least one day" "$(book $L1 month $FROM '{}')"
fails "and both times" "$(book $L1 month $FROM '{"1":{"morning_run_id":"'$LM'"}}')"
fails "a run that doesn't serve the stop is refused" "$(book $L1 month $FROM '{"1":{"pickup_point_id":"'$LP2'","morning_run_id":"'$LM'","evening_run_id":"'$LE'"}}')"
fails "a student who isn't active can't book" "$(book $S7 month $FROM "$(every 1)")"

HAND=$(day 5); HW=$($P -c "select '$HAND'::date - (extract(isodow from '$HAND'::date)::int - 1)"); HD=$($P -c "select to_char('$HAND'::date, 'FMDay')")
as $L1 "update weekly_schedules set morning_run_id = '$LM2' where student_id = '$L1' and week_start = '$HW' and day_of_week = '$HD'" >/dev/null
check "a day the student changes is remembered as theirs" "08:40:00 t" "$($P -c "select morning_departure || ' ' || left(by_hand::text, 1) from weekly_schedules where student_id = '$L1' and by_hand")"
fails "semester: not before the office sets the dates" "$(book $L1 semester $FROM "$(every 1)")"
fails "students can't set semester dates" "$(as $L1 "insert into semesters (university, starts_on, ends_on) values ('Long University', '$(day -20)', '$(day 60)')")"
fails "nor accounts staff" "$(as $A3 "insert into semesters (university, starts_on, ends_on) values ('Long University', '$(day -20)', '$(day 60)')")"
as $A2 "insert into semesters (university, starts_on, ends_on) values ('Long University', '$(day -20)', '$(day 60)')" >/dev/null
fails "two semesters can't overlap" "$(as $A2 "insert into semesters (university, starts_on, ends_on) values ('LONG university ', '$(day 50)', '$(day 90)')")"
SEE=$(book $L1 semester $FROM "$(every "1 2 3 4 5 6")" true)
check "a semester booking says what it keeps and takes away" "$(day 60) [\"$HAND\"] $(days $FROM $MONTH_END 7)" "$(field "$SEE" to) $(field "$SEE" kept) $($P -c "select jsonb_array_length('$SEE'::jsonb -> 'removed') + (select count(*) from weekly_schedules where by_hand and student_id = '$L1' and day_of_week = 'Sunday')")"
book $L1 semester $FROM "$(every "$WEEK")" >/dev/null
check "it runs to the office's date" "$(days $FROM $(day 60) 1,2,3,4,5,6,7)" "$(count $L1)"
check "the changed day stays as it was" "08:40:00" "$($P -c "select morning_departure from weekly_schedules where student_id = '$L1' and by_hand")"
check "the older booking makes room" "semester" "$($P -c "select string_agg(kind, ',') from ride_bookings where student_id = '$L1'")"
book $L1 semester $FROM "$(every "$WEEK")" false true >/dev/null
check "unless they ask to replace it too" "0" "$(count $L1 by_hand)"
check "the same university, typed differently" "$(day 60)" "$(field "$(book $L2 semester $FROM "$(every 1)")" to)"
check "one week stops on Sunday" "$($P -c "select '$FROM'::date + 14 - extract(isodow from '$FROM'::date)::int")" "$(field "$(book $L2 week $(day 9) "$(every "$WEEK")" true)" to)"

echo "--- Longer bookings: the first riding day"
fails "one day before the first riding day" "$(book $L3 day $(day 4) "$(every "$(wd $(day 4))")")"
fails "nor straight into the table" "$(as $L3 "insert into weekly_schedules (student_id, week_start, day_of_week, pickup_point_id, morning_run_id, evening_run_id) values ('$L3', '$HW', '$HD', '$LP', '$LM', '$LE')")"
check "a month starts on the first riding day" "$(day 10)" "$(field "$(book $L3 month $FROM "$(every "$WEEK")")" from)"

echo "--- Longer bookings: changing and stopping"
check "one day is booked as the student's own choice" "t 08:40:00" "$(book $L1 day $(day 12) "$(every "$(wd $(day 12))" $LM2)" >/dev/null; $P -c "select left(by_hand::text, 1) || ' ' || morning_departure from weekly_schedules where student_id = '$L1' and schedule_row_date(week_start, day_of_week) = '$(day 12)'")"
D12=$(wd $(day 12)); N12=$(days $(day 5) $(day 60) $D12)
check "from now on: every later week, except days changed by hand" "$((N12 - 1)) 1" "$(OUT=$(as $L1 "select change_rides('$(day 5)', '$(one $LM2)'::jsonb)" | grep '^{' ); echo "$(field "$OUT" days) $(field "$OUT" kept)")"
check "skipping a day months ahead works" "INSERT 0 1" "$(as $L1 "insert into ride_skips (student_id, skip_date) values ('$L1', '$(day 40)')" | tail -1)"
check "a new booking keeps the skip" "Not riding" "$($P -c "select x ->> 'reason' from jsonb_array_elements('$(book $L1 semester $FROM "$(every "$WEEK")")'::jsonb -> 'off') x")"
check "stopping one weekday" "$(days $FROM $(day 60) 7)" "$(as $L1 "select cancel_rides('$FROM', 7)" | grep -E '^[0-9]+$' | tail -1)"
fails "nobody stops someone else's rides" "$(as $L1 "select cancel_rides('$FROM', null, '$L2')")"
fails "nor accounts staff" "$(as $A3 "select cancel_rides('$FROM', null, '$L2')")"

echo "--- Longer bookings: university breaks"
as $A2 "insert into term_breaks (university, starts_on, ends_on, reason) values ('Long University', '$(day 20)', '$(day 24)', 'Mid break')" >/dev/null
check "days in a break are off" "t f" "$($P -c "select left(is_day_off('$L1', '$(day 21)')::text, 1) || ' ' || left(is_day_off('$L1', '$(day 25)')::text, 1)")"
check "not for staff who work there, nor other universities" "f" "$($P -c "update profiles set institution = 'Long University' where id = '$L4'" >/dev/null; $P -c "select is_day_off('$L4', '$(day 21)')")"
check "planning leaves the whole university out" "t f" "$($P -c "select left(('$L1' = any (students_on_break('$(day 21)')))::text, 1) || ' ' || left(('$L4' = any (students_on_break('$(day 21)')))::text, 1)")"
check "the booking names the break" "Mid break" "$($P -c "select distinct x ->> 'reason' from jsonb_array_elements('$(book $L2 semester $FROM "$(every "$WEEK")" true)'::jsonb -> 'off') x")"
BT="{\"run_id\":\"$LM\",\"coaster_id\":\"$CB\",\"driver_id\":\"$D1\"}"
book $L2 semester $FROM "$(every "$WEEK")" >/dev/null; book $L1 semester $FROM "$(every "$WEEK")" >/dev/null
check "a published day: both have a seat" "Long One:booked Long Two:booked" "$(as $A2 "select publish_runs('$(day 30)', '[$BT]'::jsonb)" >/dev/null; riding() { $P -c "select string_agg(p.full_name || ':' || r.status, ' ' order by p.full_name) from run_riders r join profiles p on p.id = r.student_id where r.run_date = '$(day 30)' and r.leg = 'morning' and p.full_name like 'Long %' and p.id in ('$L1', '$L2')"; }; riding)"
riding() { $P -c "select string_agg(p.full_name || ':' || r.status, ' ' order by p.full_name) from run_riders r join profiles p on p.id = r.student_id where r.run_date = '$(day 30)' and r.leg = 'morning' and p.id in ('$L1', '$L2')"; }
as $A2 "insert into term_breaks (university, starts_on, ends_on) values ('Long University', '$(day 30)', '$(day 31)')" >/dev/null
check "a break added later frees their seats" "Long One:skipped Long Two:skipped" "$(riding)"
as $A2 "delete from term_breaks where starts_on = '$(day 30)'" >/dev/null
check "and taking it away puts them back" "Long One:booked Long Two:booked" "$(riding)"
check "booking a published day takes a seat, stopping it gives it back" "Long Two:booked" "$(as $L1 "select cancel_rides('$(day 28)')" >/dev/null; riding)"
check "the rides before that day stay" "$(days $FROM $(day 27) 1,2,3,4,5,6,7) $(day 27)" "$(count $L1) $($P -c "select ends_on from ride_bookings where student_id = '$L1'")"

echo "--- Longer bookings: moving the semester's last day"
as $A2 "update semesters set ends_on = '$(day 50)' where university = 'Long University'" >/dev/null
check "earlier: the rides after it go" "$(day 50)" "$($P -c "select max(schedule_row_date(week_start, day_of_week)) from weekly_schedules where student_id = '$L2'")"
as $A2 "update semesters set ends_on = '$(day 65)' where university = 'Long University'" >/dev/null
check "later: the rides go on" "$(day 65) $(days $FROM $(day 65) 1,2,3,4,5,6,7)" "$($P -c "select max(schedule_row_date(week_start, day_of_week)) from weekly_schedules where student_id = '$L2'") $(count $L2)"
check "but not for someone who stopped" "$(day 27)" "$($P -c "select max(schedule_row_date(week_start, day_of_week)) from weekly_schedules where student_id = '$L1'")"

echo "--- Longer bookings: the office"
as $A2 "update runs set active = false where id = '$LM'" >/dev/null
FIX=$(day 7); FD=$($P -c "select to_char('$FIX'::date, 'FMDay')")
check "moving someone off a stopped run fixes their later weeks too" "$(( $(days $(day 8) $(day 65) $(wd $FIX)) )) 08:40:00" "$(as $A2 "select repeat_run_fix('$L2', '$FIX', '$LM2', null)" | grep -E '^[0-9]+$' | tail -1) $($P -c "select distinct morning_departure from weekly_schedules where student_id = '$L2' and day_of_week = '$FD' and schedule_row_date(week_start, day_of_week) > '$FIX'")"
fails "students can't use that" "$(as $L1 "select repeat_run_fix('$L1', '$FIX', '$LM2', null)")"
as $A2 "update runs set active = true where id = '$LM'" >/dev/null
$P -c "insert into run_trips (run_id, run_date, leg, name, coaster_id) values ('$LM', '$(day 13)', 'morning', 'Long Morning', '$LC')" >/dev/null
book $L4 month $FROM "$(every "$WEEK")" >/dev/null; book $L1 month $FROM "$(every "$WEEK")" >/dev/null
over() { as $A1 "select full_runs('$(day 13)', '$(day 14)')" | tail -1; }
check "a van with more riders than seats is seen coming" "$(day 13) 4 2" "$($P -c "select (x ->> 'date') || ' ' || (x ->> 'booked') || ' ' || (x ->> 'seats') from jsonb_array_elements('$(over)'::jsonb) x where x ->> 'run_id' = '$LM' order by 1 limit 1")"
fails "students can't see that" "$(as $L1 "select full_runs('$(day 13)', '$(day 14)')")"

echo "--- Weekend reminders"
NEXT=$($P -c "select '$TODAY'::date + 22 - extract(isodow from '$TODAY'::date)::int")
state() { as $A1 "select week_outlook('$1')" | tail -1 > /tmp/ee_outlook_$$; $P -v ON_ERROR_STOP=1 -c "select x ->> 'state' from jsonb_array_elements(\$ee\$$(cat /tmp/ee_outlook_$$)\$ee\$::jsonb) x where x ->> 'id' = '$2'"; rm -f /tmp/ee_outlook_$$; }
$P -c "delete from term_breaks; delete from ride_skips where student_id = '$L1'" >/dev/null
check "someone with rides next week is booked" "booked" "$(state $NEXT $L4)"
$P -c "delete from weekly_schedules where student_id = '$L4'" >/dev/null
check "someone without any is reminded" "empty" "$(state $NEXT $L4)"
$P -c "insert into seat_pauses (student_id, start_date, end_date) values ('$L4', '$NEXT'::date - 1, '$NEXT'::date + 8)" >/dev/null
check "not while their seat is paused" "away" "$(state $NEXT $L4)"
$P -c "delete from weekly_schedules where student_id = '$L2' and week_start = '$NEXT'; insert into term_breaks (university, starts_on, ends_on) values ('Long University', '$NEXT', '$NEXT'::date + 6)" >/dev/null
check "nor on a university break" "away" "$(state $NEXT $L2)"
check "nor after the semester" "away" "$(state "$($P -c "select '$NEXT'::date + 70")" $L2)"
fails "students can't look" "$(as $L1 "select week_outlook('$NEXT')")"

echo "--- Booked but didn't come"
miss() { for b in $2; do $P -c "insert into daily_assignments (student_id, assignment_date, driver_id, attendance_status) values ('$1', '$(day -$b)', '$D1', '${3:-absent}') on conflict (student_id, assignment_date) do update set attendance_status = excluded.attendance_status" >/dev/null; done; }
flag() { as $A1 "select coalesce((select (x ->> 'streak') || ' ' || (x ->> 'ask') || ' ' || coalesce(x ->> 'answer', '-') from jsonb_array_elements(missed_riders()) x where x ->> 'id' = '$1'), 'no flag')" | tail -1; }
mine() { as $1 "select jsonb_array_length(my_missed_rides() -> 'missed')" | tail -1; }
miss $L1 8 present; miss $L1 "5 4"
check "two missed: nothing yet" "no flag 2" "$(flag $L1) $(mine $L1)"
miss $L1 3; $P -c "update daily_assignments set late_cancel_reason = 'Sick' where student_id = '$L1' and assignment_date = '$(day -3)'" >/dev/null
check "telling the driver doesn't count" "2" "$(mine $L1)"
miss $L1 2
check "three in a row: flagged and asked" "3 true -" "$(flag $L1)"
check "still riding: yes" "0" "$(as $L1 "select answer_still_riding(true)" | grep -E '^[0-9]+$' | tail -1)"
check "the office still sees the flag, with the answer" "3 false yes" "$(flag $L1)"
check "and they aren't asked again" "0" "$(mine $L1)"
fails "students can't clear their flag" "$(as $L1 "select clear_missed_flag('$L1')")"
as $A2 "select clear_missed_flag('$L1')" >/dev/null
check "the office clears it" "no flag" "$(flag $L1)"
miss $L2 "4 3 2"
check "no: the booked rides go" "t 0" "$(as $L2 "select answer_still_riding(false) > 0" | tail -1) $(count $L2)"
check "and the flag says so" "3 false no" "$(flag $L2)"
miss $L2 1 present
check "coming back ends the row of misses" "0" "$($P -c "select cardinality(missed_since('$L2', null))")"

check "the undo works" "" "$(sqlfile supabase/rollback/20261222000000_longer_bookings_rollback.sql)"
check "booking one day still works after it" "INSERT 0 1" "$(as $L4 "insert into weekly_schedules (student_id, week_start, day_of_week, pickup_point_id, morning_run_id, evening_run_id) values ('$L4', '$HW', '$HD', '$LP', '$LM', '$LE')" | tail -1)"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261222000000_longer_bookings.sql)"

# ---------------------------------------------------------------------------
echo "--- Sector board: the timetable makes itself"
check "the update applies" "" "$(sqlfile supabase/migrations/20261223000000_sector_board.sql)"
q() { $P -c "$1"; }
bid() { printf '5b000000-0000-0000-0000-0000000000%s' "$1"; }
q "insert into pickup_zones (id, name) values ('$(bid a1)', 'Wah Cantt');
  insert into routes (id, name, price) values ('$(bid b1)', 'Board Air', 9000), ('$(bid b2)', 'Board Skans', 8000), ('$(bid b3)', 'Board NUST', 8500);" >/dev/null
check "office adds a sector" "INSERT 0 1" "$(as $A2 "insert into sectors (id, name) values ('$(bid c1)', 'E-9')" | tail -1)"
q "insert into sectors (id, name) values ('$(bid c2)', 'H-12')" >/dev/null
fails "accounts staff can't" "$(as $A3 "insert into sectors (name) values ('X')")"
fails "students can't" "$(as $L1 "insert into sectors (name) values ('X')")"
check "visitors can read them" "2" "$(q "set role anon; select count(*) from sectors" | tail -1)"
as $A2 "update routes set sector_id = '$(bid c1)' where id in ('$(bid b1)', '$(bid b2)')" >/dev/null
q "update routes set sector_id = '$(bid c1)' where id in ('$(bid b1)', '$(bid b2)'); update routes set sector_id = '$(bid c2)' where id = '$(bid b3)'" >/dev/null
uuid_of() { grep -oE '^[0-9a-f-]{36}$' | head -1; }
shift_() { as "$1" "select save_shift($2, '$3'::jsonb)"; }
HRA=$(as $A2 "select save_home_route(null, '{\"name\": \"Wah Route A\", \"area_id\": \"$(bid a1)\", \"stops\": [{\"name\": \"Gudwal\", \"minutes\": 0}, {\"name\": \"Barrier 3\", \"minutes\": 10}], \"sectors\": [{\"id\": \"$(bid c1)\", \"minutes\": 60}]}'::jsonb)" | uuid_of)
check "a home route with its stops in road order" "Gudwal:0 Barrier 3:10" "$(q "select string_agg(name || ':' || minutes_from_first, ' ' order by route_position) from pickup_points where home_route_id = '$HRA'")"
check "its stops belong to no single campus" "0" "$(q "select count(*) from pickup_points where home_route_id = '$HRA' and route_id is not null")"
HRB=$(as $A2 "select save_home_route(null, '{\"name\": \"Wah Route B\", \"near\": [\"$HRA\"], \"stops\": [{\"name\": \"Basti\", \"minutes\": 0}], \"sectors\": [{\"id\": \"$(bid c1)\", \"minutes\": 45}]}'::jsonb)" | uuid_of)
check "neighbours count both ways" "$HRB|$HRA" "$(q "select (select near[1] from home_routes where id = '$HRA'), (select near[1] from home_routes where id = '$HRB')")"
fails "accounts staff can't save one" "$(as $A3 "select save_home_route(null, '{\"name\": \"X\"}'::jsonb)")"
fails "students can't" "$(as $L1 "select save_home_route(null, '{\"name\": \"X\"}'::jsonb)")"
DAYS='[1,2,3,4,5,6,7]'
SH1=$(shift_ $A2 null "{\"sector_id\": \"$(bid c1)\", \"leg\": \"morning\", \"name\": \"1st shift\", \"time\": \"08:00\", \"weekdays\": $DAYS}" | uuid_of)
SHE=$(shift_ $A2 null "{\"sector_id\": \"$(bid c1)\", \"leg\": \"evening\", \"name\": \"1st departure\", \"time\": \"00:01\", \"weekdays\": null, \"times\": [{\"route_id\": \"$(bid b2)\", \"time\": \"00:02\"}]}" | uuid_of)
SHL=$(shift_ $A2 null "{\"sector_id\": \"$(bid c1)\", \"leg\": \"evening\", \"name\": \"Last departure\", \"time\": \"23:59\", \"weekdays\": null}" | uuid_of)
fails "students can't save a shift" "$(shift_ $L1 null "{\"sector_id\": \"$(bid c1)\", \"leg\": \"morning\", \"name\": \"X\", \"time\": \"08:00\"}")"
check "one run for each home route and shift" "6" "$(q "select count(*) from runs where from_shift and active")"
run_of() { q "select id from runs where home_route_id = '$1' and shift_id = '$2'"; }
RA1=$(run_of $HRA $SH1); RB1=$(run_of $HRB $SH1); RAE=$(run_of $HRA $SHE); RBE=$(run_of $HRB $SHE); RAL=$(run_of $HRA $SHL)
places() { q "select string_agg(coalesce(p.name, r.name) || ' ' || coalesce(to_char(s.stop_time, 'HH24:MI'), '-'), ', ' order by s.position) from run_stops s left join pickup_points p on p.id = s.pickup_point_id left join routes r on r.id = s.route_id where s.run_id = '$1'"; }
check "its name says it all" "1st shift · Wah Route A → E-9" "$(q "select name from runs where id = '$RA1'")"
check "morning times count back from the gate" "Gudwal 07:00, Barrier 3 07:10, Board Air 08:00, Board Skans 08:00" "$(places $RA1)"
check "going home: each place's own gate time, then the stops the other way round" "Board Air 00:01, Board Skans 00:02, Barrier 3 -, Gudwal -" "$(places $RAE)"
check "a home route that doesn't go to a sector has no run there" "0" "$(q "select count(*) from runs where sector_id = '$(bid c2)'")"
shift_ $A2 "'$SH1'" "{\"name\": \"1st shift\", \"time\": \"08:00\", \"extra_minutes\": 15, \"weekdays\": $DAYS, \"times\": [{\"route_id\": \"$(bid b2)\", \"time\": \"07:45\"}]}" >/dev/null
check "traffic, and the place that starts first, move the pickups" "Gudwal 06:30, Barrier 3 06:40, Board Skans 07:45, Board Air 08:00" "$(places $RA1)"
shift_ $A2 "'$SH1'" "{\"name\": \"1st shift\", \"time\": \"08:00\", \"weekdays\": $DAYS}" >/dev/null
as $A2 "select switch_run('$RB1', false)" >/dev/null
check "the office can say there is no van on one" "f" "$(q "select active from runs where id = '$RB1'")"
q "update sectors set sort_order = 1 where id = '$(bid c1)'" >/dev/null
check "and that stays" "f" "$(q "select active from runs where id = '$RB1'")"
as $A2 "select switch_run('$RB1', true)" >/dev/null
q "update sectors set active = false where id = '$(bid c1)'" >/dev/null
check "a sector switched off: no runs to pick" "0" "$(q "select count(*) from runs where from_shift and active")"
q "update sectors set active = true where id = '$(bid c1)'" >/dev/null
check "and back on" "6" "$(q "select count(*) from runs where from_shift and active")"
check "runs made by hand are left alone" "0" "$(q "select count(*) from runs where not from_shift and (shift_id is not null or kept_off)")"
fails "students can't add a place of study" "$(as $L1 "select add_place('Skans', 8000, '$(bid c1)')")"
check "the office adds one: on the timetable and the sign-up form" "1|1|E-9" "$(as $A2 "select add_place('Board Mannabi', 7000, '$(bid c1)')" >/dev/null; q "select (select count(*) from run_stops s join routes r on r.id = s.route_id where r.name = 'Board Mannabi' and s.run_id = '$RA1'), (select count(*) from departure_groups where university = 'Board Mannabi'), (select s.name from routes r join sectors s on s.id = r.sector_id where r.name = 'Board Mannabi')")"
fails "not twice" "$(as $A2 "select add_place('board mannabi', 7000, null)")"

echo "--- Sector board: booking and vans"
GUD=$(q "select id from pickup_points where name = 'Gudwal'"); BAR=$(q "select id from pickup_points where name = 'Barrier 3'"); BAS=$(q "select id from pickup_points where name = 'Basti'")
kid() { bid "e$1"; }
for n in 1 2 3 4 5; do
  POINT=$GUD; [[ $n -ge 3 ]] && POINT=$BAR; [[ $n -eq 5 ]] && POINT=$BAS
  q "insert into profiles (id, full_name, status, route_id, pickup_point_id, phone) values ('$(kid $n)', 'Board Kid $n', 'active', '$(bid b1)', '$POINT', '032$n')" >/dev/null
done
q "insert into coasters (id, coaster_number, seat_capacity) values ('$(bid d1)', 'BV-1', 2), ('$(bid d2)', 'BV-2', 3);
  insert into drivers (id, full_name, phone) values ('$(bid f1)', 'Board Driver 1', '0331'), ('$(bid f2)', 'Board Driver 2', '0332');" >/dev/null
BW=$(q "select '$TOMORROW'::date - (extract(isodow from '$TOMORROW'::date)::int - 1)"); BD=$(q "select to_char('$TOMORROW'::date, 'FMDay')")
TW=$(q "select '$TODAY'::date - (extract(isodow from '$TODAY'::date)::int - 1)"); TD=$(q "select to_char('$TODAY'::date, 'FMDay')")
bk() { q "insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_run_id) values ('$(kid $1)', '$2', '$3', $4, $5)"; }
for n in 1 2 3 4; do bk $n $BW $BD "'$RA1'" "'$RAL'" >/dev/null; done
check "a shared stop gives its own time" "07:00:00 07:10:00" "$(q "select (select morning_departure from weekly_schedules where student_id = '$(kid 1)'), (select morning_departure from weekly_schedules where student_id = '$(kid 3)')" | tr '|' ' ')"
fails "a run from another home route is refused" "$(bk 5 $BW $BD "'$RA1'" "null" 2>&1)"
bk 5 $BW $BD "'$RB1'" "null" >/dev/null 2>&1 || true
q "insert into weekly_schedules (student_id, week_start, day_of_week, morning_run_id, evening_departure) values ('$(kid 5)', '$BW', '$BD', '$RB1', '15:00') on conflict do nothing" >/dev/null
van() { printf '{"run_id":"%s","coaster_id":"%s","driver_id":"%s","loads":%s}' "$1" "$2" "$3" "$4"; }
bpub() { as $A2 "select publish_runs('$1', '$2'::jsonb)" | grep -vE '^(SET|CONTEXT)' | tail -1; }
who() { q "select coalesce(string_agg(right(p.full_name, 1) || ':' || coalesce(c.coaster_number, 'waiting'), ' ' order by p.full_name), '') from run_riders r join profiles p on p.id = r.student_id left join run_trips t on t.id = r.trip_id left join coasters c on c.id = t.coaster_id where r.run_date = '$1' and r.leg = '$2' and p.full_name like 'Board Kid%'"; }
SPLIT="[$(van $RA1 $(bid d1) $(bid f1) "[{\"run_id\":\"$RA1\",\"points\":[\"$BAR\"]}]"),$(van $RA1 $(bid d2) $(bid f2) "[{\"run_id\":\"$RA1\",\"points\":[\"$GUD\"]}]")]"
bpub $TOMORROW "$SPLIT" >/dev/null
check "two vans, split by whole stops" "1:BV-2 2:BV-2 3:BV-1 4:BV-1 5:waiting" "$(who $TOMORROW morning)"
check "each van calls only at its own stops" "Barrier 3, Board Air, Board Mannabi, Board Skans" "$(q "select string_agg(name, ', ' order by n) from trip_places((select id from run_trips where run_id = '$RA1' and run_date = '$TOMORROW' and coaster_id = '$(bid d1)'))")"
SWAP2="[$(van $RA1 $(bid d1) $(bid f1) "[{\"run_id\":\"$RA1\",\"points\":[\"$GUD\"]}]"),$(van $RA1 $(bid d2) $(bid f2) "[{\"run_id\":\"$RA1\",\"points\":[\"$BAR\"]},{\"run_id\":\"$RB1\",\"points\":null}]")]"
bpub $TOMORROW "$SWAP2" >/dev/null
check "a new plan moves them, and a neighbour's riders join the spare seat" "1:BV-1 2:BV-1 3:BV-2 4:BV-2 5:BV-2" "$(who $TOMORROW morning)"
check "the joined van calls at both routes' stops, by time" "Barrier 3 07:10, Basti 07:15, Board Air 08:00, Board Mannabi 08:00, Board Skans 08:00" "$(q "select string_agg(name || ' ' || to_char(stop_time, 'HH24:MI'), ', ' order by n) from trip_places((select id from run_trips where run_id = '$RA1' and run_date = '$TOMORROW' and coaster_id = '$(bid d2)'))")"
check "the joined student keeps their own list" "$RB1" "$(q "select run_id from run_riders where student_id = '$(kid 5)' and leg = 'morning'")"
check "and can see their trip" "1" "$(as $(kid 5) "select count(*) from run_trips" | tail -1)"
check "publishing again changes nothing" "1:BV-1 2:BV-1 3:BV-2 4:BV-2 5:BV-2" "$(bpub $TOMORROW "$SWAP2" >/dev/null; who $TOMORROW morning)"
MIX="[$(van $RA1 $(bid d1) $(bid f1) "[{\"run_id\":\"$RAE\",\"points\":null}]")]"
fails "a van can't mix shifts" "$(as $A2 "select publish_runs('$TOMORROW', '$MIX'::jsonb)")"
RBL=$(run_of $HRB $SHL); HOME_="[$(van $RAL $(bid d2) $(bid f2) "[{\"run_id\":\"$RBL\",\"points\":null}]")]"
bpub $TOMORROW "$HOME_" >/dev/null
check "going home: the stops nearest the sector first" "Board Air, Board Mannabi, Board Skans, Basti, Barrier 3, Gudwal" "$(q "select string_agg(name, ', ' order by n) from trip_places((select id from run_trips where run_id = '$RAL' and run_date = '$TOMORROW'))")"
check "more riders than its seats still wait" "1:BV-2 2:BV-2 3:BV-2 4:waiting" "$(who $TOMORROW evening)"
fails "students can't read the vans' loads" "$(q "set role anon; select * from trip_loads" 2>&1)"
check "nor the office's plans" "0" "$(q "insert into shift_plans (shift_id, weekday, vans) values ('$SH1', 1, '[]')" >/dev/null; as $L1 "select count(*) from shift_plans" | tail -1)"
fails "a plan is for a date or a weekday, not both" "$(q "insert into shift_plans (shift_id, weekday, plan_date, vans) values ('$SH1', 2, '$TODAY', '[]')" 2>&1)"

echo "--- Sector board: on the road"
q "delete from run_riders where run_date = '$TODAY' and student_id in (select id from profiles where full_name like 'Board Kid%')" >/dev/null
q "insert into weekly_schedules (student_id, week_start, day_of_week, morning_departure, evening_run_id) select id, '$TW', '$TD', '07:00', '$RAE' from profiles where full_name in ('Board Kid 1', 'Board Kid 2', 'Board Kid 3') on conflict (student_id, week_start, day_of_week) do update set evening_run_id = excluded.evening_run_id" >/dev/null
bpub $TODAY "[$(van $RAE $(bid d2) $(bid f1) null),$(van $RAL $(bid d1) $(bid f2) null)]" >/dev/null
TE=$(q "select id from run_trips where run_id = '$RAE' and run_date = '$TODAY'"); TL=$(q "select id from run_trips where run_id = '$RAL' and run_date = '$TODAY'")
count_() { as "$1" "select save_headcount('$TE', $2)"; }
fails "another driver can't count" "$(count_ $(bid f2) 3)"
fails "nor a student" "$(count_ $(kid 1) 3)"
count_ $(bid f1) 4 >/dev/null
check "the driver counts who is inside" "4" "$(as $(bid f1) "select driver_day('$TODAY') -> 0 ->> 'headcount'" | tail -1)"
missed() { as "$1" "select missed_my_van()" | tail -1; }
fails "someone with no ride home" "$(as $(kid 5) "select missed_my_van()")"
check "missed the van: a seat on the next one" '{"van": "BV-1", "time": "23:59", "moved": true, "driver": "Board Driver 2", "contact": "0332"}' "$(missed $(kid 1))"
check "on the new van's list, remembering the one they missed" "$TL|booked|23:59:00|$TE" "$(q "select trip_id, status, stop_time, missed_trip_id from run_riders where student_id = '$(kid 1)' and run_date = '$TODAY'")"
check "their booking follows" "$RAL|23:59:00" "$(q "select evening_run_id, evening_departure from weekly_schedules where student_id = '$(kid 1)' and week_start = '$TW' and day_of_week = '$TD'")"
bpub $TODAY "[$(van $RAE $(bid d2) $(bid f1) null)]" >/dev/null
check "publishing again leaves them there" "$TL" "$(q "select trip_id from run_riders where student_id = '$(kid 1)' and run_date = '$TODAY'")"
missed $(kid 2) >/dev/null
check "no seat left: call the office" '{"why": "full", "time": "23:59", "moved": false}' "$(missed $(kid 3))"
fails "not before your own van's time" "$(as $(kid 1) "select missed_my_van()")"
check "fares and lists for everyone else are unchanged" "$TE|booked" "$(q "select trip_id, status from run_riders where student_id = '$(kid 3)' and run_date = '$TODAY'")"

echo "--- Sector board: taking a stop off"
as $A2 "select save_home_route('$HRA', '{\"name\": \"Wah Route A\", \"stops\": [{\"id\": \"$GUD\", \"name\": \"Gudwal\", \"minutes\": 0}, {\"name\": \"New stop\", \"minutes\": 5}], \"sectors\": [{\"id\": \"$(bid c1)\", \"minutes\": 60}]}'::jsonb)" >/dev/null
check "riders still use it: hidden, not deleted" "f" "$(q "select active from pickup_points where id = '$BAR'")"
NEWS=$(q "select id from pickup_points where name = 'New stop'")
as $A2 "select save_home_route('$HRA', '{\"name\": \"Wah Route A\", \"stops\": [{\"id\": \"$GUD\", \"name\": \"Gudwal\", \"minutes\": 0}], \"sectors\": [{\"id\": \"$(bid c1)\", \"minutes\": 60}]}'::jsonb)" >/dev/null
check "nobody uses it: gone" "0" "$(q "select count(*) from pickup_points where id = '$NEWS'")"
check "a neighbour taken off one route goes from both" "{}|{}" "$(q "select (select near from home_routes where id = '$HRA'), (select near from home_routes where id = '$HRB')")"

echo "--- Sector board: signing up with a shared stop"
signup() { q "update profiles set requested_route_id = '$1', pickup_point_id = '$2' where id = '$(kid 5)'" 2>&1; }
check "a stop on a home route that goes there" "UPDATE 1" "$(signup $(bid b1) $GUD | tail -1)"
fails "not one that doesn't" "$(signup $(bid b3) $GUD)"

check "the undo works" "" "$(sqlfile supabase/rollback/20261223000000_sector_board_rollback.sql)"
check "and switches off the runs it made" "0" "$(q "select count(*) from runs where name like '%Wah Route%' and active")"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261223000000_sector_board.sql)"
check "twice" "" "$(sqlfile supabase/migrations/20261223000000_sector_board.sql)"

echo "--- Reminders: the inbox"
check "the photo update applies here" "" "$(sqlfile supabase/migrations/20261224000000_admin_alerts_and_photo.sql)"
check "the reminders update applies" "" "$(sqlfile supabase/migrations/20261226000000_reminders.sql)"
RM1=1b000000-0000-0000-0000-000000000001; RM2=1b000000-0000-0000-0000-000000000002
q "create table if not exists push_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid, endpoint text);
  insert into profiles (id, full_name, status, role) values ('$RM1', 'Rem One', 'pending', 'student'), ('$RM2', 'Rem Two', 'active', 'student');
  insert into push_subscriptions (user_id, endpoint) values ('$RM2', 'https://push.example/1'), ('$RM2', 'https://push.example/2');" >/dev/null
q "update profiles set status = 'active' where id = '$RM1'" >/dev/null
check "approving a student puts a message in their inbox" "approved|t|queued" "$(q "select kind, urgent, status from inbox_messages where user_id = '$RM1'")"
check "they see their own message" "1" "$(as $RM1 "select count(*) from inbox_messages" | tail -1)"
check "another student sees none of it" "0" "$(as $RM2 "select count(*) from inbox_messages where user_id = '$RM1'" | tail -1)"
check "operations staff see it" "1" "$(as $A2 "select count(*) from inbox_messages where user_id = '$RM1'" | tail -1)"
check "accounts staff don't" "0" "$(as $A3 "select count(*) from inbox_messages" | tail -1)"
fails "nobody writes to the inbox directly" "$(as $RM1 "insert into inbox_messages (user_id, kind, title, body) values ('$RM1', 'note', 'a', 'b')")"
fails "nor marks a message sent" "$(as $RM1 "update inbox_messages set status = 'sent'")"
fails "nor queues one" "$(as $RM1 "select queue_message('$RM1', 'note', 'a', 'b', null, 'k')")"
check "someone else's read changes nothing" "0" "$(as $RM2 "select mark_inbox_read(array(select id from inbox_messages))" | tail -1)"
check "reading marks it read" "1" "$(as $RM1 "select mark_inbox_read()" | tail -1)"
check "only once" "0" "$(as $RM1 "select mark_inbox_read()" | tail -1)"
q "insert into student_documents (student_id, kind, path) values ('$RM2', 'photo', '$RM2/passport-1.jpg');
  update student_documents set status = 'rejected', reason = 'Face is not clear.' where student_id = '$RM2'" >/dev/null
check "a photo sent back tells the student why" "photo_back|Your passport photo was sent back: Face is not clear." "$(q "select kind, body from inbox_messages where user_id = '$RM2'")"
q "update student_documents set path = '$RM2/passport-2.jpg', status = 'pending', reason = null where student_id = '$RM2';
  update student_documents set status = 'rejected', reason = 'Plain background please.' where student_id = '$RM2'" >/dev/null
check "a new photo sent back again: a new message" "2" "$(q "select count(*) from inbox_messages where user_id = '$RM2'")"
q "update student_documents set status = 'rejected', reason = 'Again' where student_id = '$RM2'" >/dev/null
check "the same photo twice: no second message" "2" "$(q "select count(*) from inbox_messages where user_id = '$RM2'")"
q "insert into driver_leave_requests (driver_id, start_date, end_date) values ('$D2', '$TOMORROW', '$TOMORROW');
  update driver_leave_requests set status = 'approved' where driver_id = '$D2' and start_date = '$TOMORROW'" >/dev/null
check "the driver hears their leave is approved" "Leave approved|t" "$(q "select title, body like 'Your leave is approved: %' from inbox_messages where user_id = '$D2'")"
check "and only the driver sees it" "1|0" "$(as $D2 "select count(*) from inbox_messages" | tail -1)|$(as $D1 "select count(*) from inbox_messages" | tail -1)"
MSG=$(q "select id from inbox_messages where user_id = '$D2'")
fails "a student can't mark a message forwarded" "$(as $RM1 "select inbox_forwarded('$MSG')")"
as $A2 "select inbox_forwarded('$MSG')" >/dev/null
check "the office marks one sent on WhatsApp" "$A2" "$(q "select forwarded_by from inbox_messages where id = '$MSG'")"
check "phones with alerts, counted once per person" "1" "$(as $A2 "select alert_phone_counts()->>'students_on'" | tail -1)"
fails "students can't count them" "$(as $RM1 "select alert_phone_counts()")"
check "the clock says it isn't set up here" "not set up" "$(q "select reminder_clock()")"
fails "users can't run the clock" "$(as $RM1 "select reminder_clock()")"
check "the reminders undo works" "" "$(sqlfile supabase/rollback/20261226000000_reminders_rollback.sql)"
check "approving still works after the undo" "UPDATE 1" "$(q "update profiles set status = 'pending' where id = '$RM1'" 2>&1 | tail -1)"
check "and it can be applied again" "" "$(sqlfile supabase/migrations/20261226000000_reminders.sql)"
check "twice" "" "$(sqlfile supabase/migrations/20261226000000_reminders.sql)"

echo "--- A week inside a semester splits it, and later days follow the later half"
check "the QA update applies here" "" "$(sqlfile supabase/migrations/20261227000000_qa_db_hardening.sql)"
check "the split fix applies here" "" "$(sqlfile supabase/migrations/20261228000000_split_booking_days.sql)"
$P -c "select set_config('ee.run_admin', 'on', false); delete from ride_skips where student_id = '$L2'; delete from weekly_schedules where student_id = '$L2'; delete from ride_bookings where student_id = '$L2'" >/dev/null
book $L2 semester $FROM "$(every "$WEEK")" >/dev/null
WK=$(day 16); WK_END=$($P -c "select '$WK'::date + 7 - extract(isodow from '$WK'::date)::int")
book $L2 week $WK "$(every "$WEEK")" >/dev/null
check "semester, then the week, then the rest of the semester" "semester:$FROM week:$($P -c "select '$WK'::date - (extract(isodow from '$WK'::date)::int - 1)") semester:$($P -c "select '$WK_END'::date + 1")" "$($P -c "select string_agg(kind || ':' || starts_on, ' ' order by starts_on) from ride_bookings where student_id = '$L2'")"
check "no day after the week points at the first half" "0" "$($P -c "select count(*) from weekly_schedules w join ride_bookings b on b.id = w.booking_id where w.student_id = '$L2' and schedule_row_date(w.week_start, w.day_of_week) > '$WK_END' and b.starts_on = '$FROM'")"
check "they point at the later half" "t" "$($P -c "select count(*) > 0 from weekly_schedules w join ride_bookings b on b.id = w.booking_id where w.student_id = '$L2' and b.starts_on > '$WK_END'")"
check "the split fix can be undone" "" "$(sqlfile supabase/rollback/20261228000000_split_booking_days_rollback.sql)"
check "and applied again" "" "$(sqlfile supabase/migrations/20261228000000_split_booking_days.sql)"

echo; echo "$pass passed, $fail failed"
