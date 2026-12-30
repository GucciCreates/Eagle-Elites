#!/usr/bin/env bash
# What each office role, a driver and a student may do (20270105000000_office_roles.sql),
# against the database import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'e6000000-0000-0000-0000-%012d' "$1"; }
# Every try is taken back, so the order doesn't matter.
as() { q "begin; set local role authenticated; set local request.jwt.claim.sub = '$1'; $2; rollback"; }
OWNER=$(id 1); OPS=$(id 2); ACC=$(id 3); D1=$(id 11); D2=$(id 12); A=$(id 21); B=$(id 22); C=$(id 23); T1=$(id 31); T2=$(id 32); T3=$(id 33); RUN=$(id 41)

# The stand-in has no photo store or help messages, and its settings are open:
# small ones and the live settings rules, then the new rules again on top.
q "create schema if not exists storage; create table if not exists storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[] language sql immutable as \$\$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] \$\$;
grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;
create table if not exists help_messages (id uuid primary key default gen_random_uuid(), student_id uuid, message text); alter table help_messages enable row level security;
create policy a on help_messages for all to authenticated using (is_privileged()) with check (is_privileged()); grant select, insert, update, delete on help_messages to authenticated;
alter table app_settings enable row level security; create policy a on app_settings for all to authenticated using (exists (select 1 from admin_users where id = auth.uid())) with check (exists (select 1 from admin_users where id = auth.uid()));
create policy r on app_settings for select to authenticated using (true); grant select, insert, update, delete on app_settings to authenticated" | grep ERROR
$P -v ON_ERROR_STOP=1 -f supabase/migrations/20270105000000_office_roles.sql 2>&1 | grep ERROR
q "insert into auth.users values ('$A'), ('$B'), ('$C');
insert into admin_users (id, staff_role) values ('$OWNER', 'owner'), ('$OPS', 'operations'), ('$ACC', 'accounts');
insert into drivers (id, full_name, active) values ('$D1', 'Driver One', true), ('$D2', 'Driver Two', true);
insert into profiles (id, full_name, status, role) values ('$A', 'Rider A', 'active', 'student'), ('$B', 'Rider B', 'active', 'student'), ('$C', 'Rider C', 'pending', 'student');
insert into runs (id, name, leg) values ('$RUN', 'Test run', 'morning');
insert into run_trips (id, run_id, name, run_date, leg, driver_id) values ('$T1', '$RUN', 'Test', pk_today(), 'morning', '$D1'), ('$T2', '$RUN', 'Test', pk_today(), 'morning', '$D2'), ('$T3', '$RUN', 'Test', pk_today() - 5, 'morning', '$D1');
insert into run_riders (run_id, trip_id, student_id, run_date, leg) values ('$RUN', '$T1', '$A', pk_today(), 'morning'), ('$RUN', '$T2', '$B', pk_today(), 'morning'), ('$RUN', '$T3', '$B', pk_today() - 5, 'morning');
insert into app_settings (key, value) values ('payment', '{\"account_number\": \"111\"}') on conflict (key) do update set value = excluded.value;
insert into help_messages (student_id, message) values ('$A', 'Test');
insert into storage.objects select b, s || '/x.jpg' from unnest(array['student-photos', 'fee-receipts', 'payment-proofs', 'expense-receipts']) b, unnest(array['$A', '$B']) s" | grep ERROR

echo "--- Settings"
bank() { as "$1" "with u as (update app_settings set value = '{\"account_number\": \"999\"}' where key = 'payment' returning 1) select count(*) from u"; }
rules() { as "$1" "with u as (update app_settings set value = value where key = 'operations' returning 1) select count(*) from u"; }
check "an owner changes the bank account" "1" "$(bank "$OWNER")"
check "operations can't" "0" "$(bank "$OPS")"
check "accounts can't" "0" "$(bank "$ACC")"
check "a student can't" "0" "$(bank "$A")"
fails "nor by saving it as new" "$(as "$ACC" "insert into app_settings (key, value) values ('payment', '{}') on conflict (key) do update set value = excluded.value")" "row-level security"
check "nor by deleting it" "0" "$(as "$OPS" "with d as (delete from app_settings where key = 'payment' returning 1) select count(*) from d")"
check "operations change the ride rules, accounts can't" "1 0" "$(rules "$OPS") $(rules "$ACC")"

echo "--- Approving"
approve() { as "$1" "with u as (update profiles set status = 'active' where id = '$C' returning 1) select count(*) from u"; }
check "operations approve a student" "1" "$(approve "$OPS")"
check "so does an owner" "1" "$(approve "$OWNER")"
fails "accounts can't" "$(approve "$ACC")" "Only operations staff and owners can approve"
check "accounts still move a fee date" "1" "$(as "$ACC" "with u as (update profiles set fee_extended_until = pk_today() + 3 where id = '$A' returning 1) select count(*) from u")"

echo "--- Pictures"
sees() { as "$1" "select coalesce(string_agg(distinct bucket_id, ' ' order by bucket_id), '-') from storage.objects"; }
photos() { as "$1" "select coalesce(string_agg(case when name like '$A%' then 'A' else 'B' end, ' ' order by name), '-') from storage.objects where bucket_id = 'student-photos'"; }
check "an owner sees all" "expense-receipts fee-receipts payment-proofs student-photos" "$(sees "$OWNER")"
check "operations: passport photos only" "student-photos" "$(sees "$OPS")"
check "accounts: money pictures only" "expense-receipts fee-receipts payment-proofs" "$(sees "$ACC")"
check "a driver: only their own riders, not last week's" "A" "$(photos "$D1")"
check "another driver: theirs" "B" "$(photos "$D2")"
check "a driver: no money pictures" "student-photos" "$(sees "$D1")"
q "update drivers set active = false where id = '$D2'"; check "a switched-off driver: none" "-" "$(sees "$D2")"
check "a student: only their own photo" "A" "$(photos "$A")"

echo "--- Reports"
drop() { as "$1" "with d as (delete from help_messages where student_id = '$A' returning 1) select count(*) from d"; }
check "only an owner deletes a help message" "1 0 0" "$(drop "$OWNER") $(drop "$OPS") $(drop "$ACC")"
check "the office still answers one" "1" "$(as "$OPS" "with u as (update help_messages set message = message where student_id = '$A' returning 1) select count(*) from u")"
echo; echo "$pass passed, $fail failed"
