#!/usr/bin/env bash
# Checking, recording and handing in payments (20270107000000_office_payments.sql),
# against the database import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'fa000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claim.sub = '$1'; $2"; }
OWNER=$(id 1); OPS=$(id 2); ACC=$(id 3); A=$(id 11); B=$(id 12); C=$(id 13); RT=$(id 21); R1=$(id 31); R2=$(id 32); R3=$(id 33); R4=$(id 34)
# Fee day today, two months back: two months and today are owed.
q "set session_replication_role = replica; insert into auth.users select x::uuid from unnest(array['$OWNER','$OPS','$ACC','$A','$B','$C']) x on conflict do nothing;
insert into admin_users (id, staff_role) values ('$OWNER', 'owner'), ('$OPS', 'operations'), ('$ACC', 'accounts');
insert into routes (id, name, price) values ('$RT', 'Pay test', 14000);
insert into profiles (id, full_name, status, role, route_id, fee_status, fee_start_date, fee_due_date) select x.id::uuid, x.name, 'active', 'student', '$RT', 'unpaid', d, d
  from (values ('$A', 'Pay A'), ('$B', 'Pay B'), ('$C', 'Pay C')) x(id, name), (select (date_trunc('month', pk_today()) - interval '2 months')::date as d) y" | grep ERROR
M1=$(q "select (date_trunc('month', pk_today()) - interval '2 months')::date"); M2=$(q "select ('$M1'::date + interval '1 month')::date"); M3=$(q "select ('$M1'::date + interval '2 months')::date")
name() { q "select to_char('$1'::date, 'FMMonth')"; }
sent() { q "insert into fee_receipts (id, student_id, fee_month, amount_pkr, method, paid_to, paid_on, proof_path) values ('$1', '$2', '$3', 14000, '$4', $5, pk_today(), $6)"; }
due() { q "select fee_due_date from profiles where id = '$1'"; }
said() { q "select count(*) from inbox_messages where kind = '$1' and user_id = '$2'"; }
paid() { q "select count(*) from fee_payments where student_id = '$1'"; }
TODAY=$(q "select pk_today()")

echo "--- Who may"
fails "a student can't open it" "$(as "$A" "select office_payments()")" "Only accounts staff"
fails "operations can't" "$(as "$OPS" "select office_payments()")" "Only accounts staff"
fails "nor accept" "$(as "$OPS" "select check_payment('$R1', true)")" "Only accounts staff"
fails "nor record" "$(as "$OPS" "select record_payment('$A', '$M1', 14000, null, '$TODAY')")" "Only accounts staff"
fails "nor remove" "$(as "$OPS" "select remove_payment('$R1')")" "Only accounts staff"
fails "nor hand in" "$(as "$OPS" "select hand_in_cash(array['$R1']::uuid[])")" "Only accounts staff"
fails "nor change a fee" "$(as "$OPS" "select set_student_fee('$A', 1)")" "Only accounts staff"
fails "nor remind" "$(as "$OPS" "select remind_fees(array['$A']::uuid[])")" "Only accounts staff"
fails "the inner parts are closed" "$(as "$ACC" "select same_receipt_pictures()")" "permission denied"
check "accounts can" "3" "$(as "$ACC" "select count(*) from jsonb_array_elements(office_payments() -> 'students') s where s ->> 'name' like 'Pay _' and s ->> 'fee' = '14000'")"

echo "--- Accept"
sent "$R1" "$A" "$M1" online null "'$A/1.jpg'"; sent "$R2" "$B" "$M1" cash "'Hammad'" null
check "both are waiting" "Pay A online,Pay B cash" "$(as "$ACC" "select string_agg((w ->> 'name') || ' ' || (w ->> 'method'), ',' order by w ->> 'name') from jsonb_array_elements(office_payments() -> 'waiting') w where w ->> 'name' like 'Pay _'")"
fails "an amount is needed" "$(as "$ACC" "select check_payment('$R1', true, 0)")" "Write the amount"
fails "a number that is too short" "$(as "$ACC" "select check_payment('$R1', true, 14000, null, 'F-1')")" "Check the bank number"
check "accepted" "" "$(as "$ACC" "select check_payment('$R1', true, 13500, null, 'FT-47 733')")"
check "with the amount the office saw" "13500 bank FT-47 733" "$(q "select amount::int || ' ' || method || ' ' || bank_number from fee_payments where student_id = '$A'")"
check "the next month is due" "$M2" "$(due "$A")"
check "the student is told" "1" "$(said receipt_accepted "$A")"
fails "a second tap does nothing" "$(as "$ACC" "select check_payment('$R1', true, 13500)")" "already checked"
fails "nor sends it back" "$(as "$ACC" "select check_payment('$R1', false, null, null, null, 'Not clear')")" "already checked"
check "cash, to who really took it" "" "$(as "$OWNER" "select check_payment('$R2', true, 14000, ' Waleed ')")"
check "is with that person" "Waleed 14000" "$(as "$ACC" "select (c ->> 'paid_to') || ' ' || (c ->> 'amount')::numeric::int from jsonb_array_elements(office_payments() -> 'cash') c where c ->> 'name' = 'Pay B'")"

echo "--- Never twice"
sent "$R3" "$B" "$M2" online null "'$B/2.jpg'"
fails "the same bank number" "$(as "$ACC" "select check_payment('$R3', true, 14000, null, 'ft47733')")" "already used: Pay A, $(name "$M1")"
fails "also when recorded by hand" "$(as "$ACC" "select record_payment('$C', '$M1', 14000, null, '$TODAY', 'FT47733')")" "already used: Pay A"
fails "a month that waits to be checked" "$(as "$ACC" "select record_payment('$B', '$M2', 14000, 'Hammad', '$TODAY')")" "Check that one"
q "insert into fee_payments (student_id, fee_month, amount) values ('$B', '$M2', 14000)" >/dev/null
check "the page says that month is paid" "true" "$(as "$ACC" "select w ->> 'paid' from jsonb_array_elements(office_payments() -> 'waiting') w where w ->> 'id' = '$R3'")"
fails "accepting it is refused" "$(as "$ACC" "select check_payment('$R3', true)")" "$(name "$M2") is already paid"
check "and it still waits" "pending" "$(q "select status from fee_receipts where id = '$R3'")"
fails "sending back needs a reason" "$(as "$ACC" "select check_payment('$R3', false)")" "Say what is wrong"
check "sent back" "" "$(as "$ACC" "select check_payment('$R3', false, null, null, null, 'This was already counted')")"
check "with the reason" "$(name "$M2"): This was already counted" "$(q "select right(body, char_length('$(name "$M2"): This was already counted')) from inbox_messages where kind = 'receipt_back' and user_id = '$B'")"

echo "--- The same picture"
q "create schema if not exists storage; create table if not exists storage.objects (bucket_id text, name text)" >/dev/null
sent "$R4" "$C" "$M1" online null "'$C/1.jpg'"
check "no photo store details: the page still opens" "t" "$(as "$ACC" "select (office_payments() -> 'waiting') is not null")"
q "alter table storage.objects add column if not exists metadata jsonb; insert into storage.objects (bucket_id, name, metadata) values ('fee-receipts', '$A/1.jpg', '{\"eTag\": \"x1\"}'), ('fee-receipts', '$C/1.jpg', '{\"eTag\": \"x1\"}')" >/dev/null
check "says whose it was" "Pay A, $(name "$M1")" "$(as "$ACC" "select w ->> 'same' from jsonb_array_elements(office_payments() -> 'waiting') w where w ->> 'id' = '$R4'")"
q "update storage.objects set metadata = '{\"eTag\": \"x2\"}' where name = '$C/1.jpg'" >/dev/null
check "another picture is fine" "" "$(as "$ACC" "select w ->> 'same' from jsonb_array_elements(office_payments() -> 'waiting') w where w ->> 'id' = '$R4'")"
as "$ACC" "select check_payment('$R4', false, null, null, null, 'Not clear')" >/dev/null

echo "--- Record by hand"
rec() { as "$ACC" "select record_payment('$C', '$1', $2, $3, $4)"; }
fails "an amount" "$(rec "$M1" null "'Hammad'" "'$TODAY'")" "Write the amount"
fails "not in the future" "$(rec "$M1" 9000 "'Hammad'" "pk_today() + 1")" "Check the day"
fails "who took it" "$(rec "$M1" 9000 "'H'" "'$TODAY'")" "who took the cash"
check "recorded" "" "$(rec "$M1" 9000 "'Hammad'" "'$TODAY'")"
check "the next month is due" "$M2" "$(due "$C")"
check "they are told" "The office has your PKR 9,000 for $(name "$M1")." "$(q "select body from inbox_messages where kind = 'payment_recorded' and user_id = '$C'")"
fails "a second tap doesn't pay the next month" "$(rec "$M1" 9000 "'Hammad'" "'$TODAY'")" "already paid for $(name "$M1")"
check "one payment" "1" "$(paid "$C")"
check "straight to the bank" "" "$(rec "$M2" 14000 null "'$TODAY'")"
check "is not cash" "1" "$(as "$ACC" "select count(*) from jsonb_array_elements(office_payments() -> 'cash') c where c ->> 'name' = 'Pay C'")"

echo "--- Cash handed in"
ids() { q "select array_agg(id) from fee_payments where paid_to = 'Hammad' and student_id = '$C'"; }
HAM=$(ids)
check "handed in" "9000" "$(as "$ACC" "select hand_in_cash('$HAM')::int")"
check "off the list" "0" "$(as "$ACC" "select count(*) from jsonb_array_elements(office_payments() -> 'cash') c where c ->> 'name' = 'Pay C'")"
fails "once" "$(as "$ACC" "select hand_in_cash('$HAM')")" "already handed in"
check "it is written down" "Hammad 9000" "$(q "select (details ->> 'from') || ' ' || (details ->> 'amount')::numeric::int from admin_activity_log where action = 'Cash handed in' order by created_at desc limit 1")"
check "Hammad stays in the list of names" "t" "$(as "$ACC" "select office_payments() -> 'takers' ? 'Hammad'")"

echo "--- A mistake"
F=$(q "select id from fee_payments where student_id = '$C' and fee_month = '$M2'")
check "removed" "" "$(as "$ACC" "select remove_payment('$F')")"
check "that month is due again" "$M2" "$(due "$C")"
check "they are told, as with each one recorded" "3" "$(said payment_recorded "$C")"
fails "once" "$(as "$ACC" "select remove_payment('$F')")" "no longer on the list"
F=$(q "select id from fee_payments where student_id = '$A' and fee_month = '$M1'")
as "$ACC" "select remove_payment('$F')" >/dev/null
check "an accepted one goes back to the student" "rejected $M1" "$(q "select status from fee_receipts where id = '$R1'") $(due "$A")"
check "its bank number is free again" "" "$(as "$ACC" "select record_payment('$A', '$M1', 14000, null, '$TODAY', 'FT-47733')")"

echo "--- A student's own fee"
check "set" "" "$(as "$ACC" "select set_student_fee('$A', 12500)")"
check "it counts" "12500" "$(as "$ACC" "select s ->> 'fee' from jsonb_array_elements(office_payments() -> 'students') s where s ->> 'id' = '$A'")"
fails "not nothing" "$(as "$ACC" "select set_student_fee('$A', 0)")" "Write the fee"
q "grant select, update on profiles to authenticated; create policy pay_test on profiles for all to authenticated using (id = auth.uid())" >/dev/null
check "a student's change reaches their row" "$A" "$(as "$A" "update profiles set own_fee = 5 where id = '$A' returning id")"
check "a student can't change it" "12500" "$(q "select own_fee from profiles where id = '$A'")"
q "drop policy pay_test on profiles" >/dev/null
fails "operations can't for someone who rides" "$(q "begin; set local request.jwt.claim.sub = '$OPS'; set local role authenticated; reset role; update profiles set own_fee = 5 where id = '$A'; rollback")" "Only accounts staff"
check "back to the usual one" "14000" "$(as "$ACC" "select set_student_fee('$A', null)" >/dev/null; q "select student_fee('$A')")"

echo "--- Reminders"
check "who owes" "2" "$(as "$ACC" "select remind_fees(array['$A','$C']::uuid[])")"
check "once a day" "0" "$(as "$ACC" "select remind_fees(array['$A','$C']::uuid[])")"
q "set session_replication_role = replica; update profiles set fee_due_date = pk_today() + 9 where id = '$B'" >/dev/null
check "not who has paid" "0" "$(as "$ACC" "select remind_fees(array['$B']::uuid[])")"

echo "--- Reading payments"
check "a student sees their own" "1" "$(as "$A" "select count(distinct student_id) from fee_payments")"

echo "--- Undo"
r=$($P -v ON_ERROR_STOP=1 -f supabase/rollback/20270107000000_office_payments_rollback.sql 2>&1 | grep ERROR); check "the undo runs" "" "$r"
check "the payments stay" "1" "$(paid "$A")"
r=$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20270107000000_office_payments.sql 2>&1 | grep ERROR); check "and it goes on again" "" "$r"
r=$($P -v ON_ERROR_STOP=1 -f supabase/migrations/20270107000000_office_payments.sql 2>&1 | grep ERROR); check "twice is safe" "" "$r"

echo; echo "$pass passed, $fail failed"
