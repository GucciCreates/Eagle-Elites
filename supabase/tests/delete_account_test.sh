#!/usr/bin/env bash
# Delete my account (20270102000000_delete_account.sql), against the database
# import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
fails() { if [[ "$2" == *ERROR*"$3"* ]]; then pass=$((pass+1)); echo "PASS  $1 (refused)"; else fail=$((fail+1)); echo "FAIL  $1: expected refusal [$3], got [$2]"; fi; }
id() { printf 'f0000000-0000-0000-0000-%012d' "$1"; }
as() { q "set role authenticated; set request.jwt.claims = '{\"sub\": \"$1\", \"role\": \"authenticated\"}'; $2"; }
GO=$(id 1); STAY=$(id 2); EMPTY=$(id 3); STAFF=$(id 4); DRIVER=$(id 5); ASKED=$(id 6)
ALL="'$GO', '$STAY', '$EMPTY', '$STAFF', '$DRIVER', '$ASKED'"

# As on the live site: logins, the links to a student's profile, who is asking,
# and no free pass for this script's own database user.
q "create or replace function auth.uid() returns uuid language sql stable as \$\$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid \$\$;
create or replace function auth.jwt() returns jsonb language sql stable as \$\$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb \$\$;
create or replace function is_privileged() returns boolean language sql stable security definer set search_path = public as \$\$ select exists (select 1 from admin_users where id = auth.uid()) or coalesce(auth.jwt() ->> 'role', '') = 'service_role' \$\$;
insert into auth.users select id from profiles union select id from admin_users union select id from drivers on conflict do nothing;
insert into auth.users values ('$GO'), ('$STAY'), ('$EMPTY'), ('$STAFF'), ('$DRIVER'), ('$ASKED');
delete from fee_payments where student_id not in (select id from profiles); delete from weekly_schedules where student_id not in (select id from profiles); delete from daily_assignments where student_id not in (select id from profiles);
alter table profiles add constraint live_profile foreign key (id) references auth.users (id) on delete cascade;
alter table fee_payments add constraint live_fee foreign key (student_id) references profiles (id) on delete cascade;
alter table weekly_schedules add constraint live_week foreign key (student_id) references profiles (id) on delete cascade;
alter table daily_assignments add constraint live_trip foreign key (student_id) references profiles (id) on delete cascade;" | grep ERROR

DAY="(pk_today() + 1)"
q "set request.jwt.claims = '{\"role\": \"service_role\"}';
insert into admin_users (id) values ('$STAFF'); insert into drivers (id, full_name) values ('$DRIVER', 'Test driver');
insert into profiles (id, full_name, status, role) values ('$GO', 'Going Student', 'active', 'student'), ('$STAY', 'Staying Student', 'active', 'student'), ('$EMPTY', 'Just Joined', 'incomplete', 'student'), ('$ASKED', 'Asked Office', 'active', 'student');" | grep ERROR
for s in "$GO" "$STAY"; do
  q "set request.jwt.claims = '{\"role\": \"service_role\"}';
  insert into fee_payments (student_id, fee_month, amount) values ('$s', date_trunc('month', pk_today())::date, 14000), ('$s', (date_trunc('month', pk_today()) - interval '1 month')::date, 13000);
  insert into fee_receipts (student_id, fee_month, amount_pkr, method, paid_to, paid_on, status) values ('$s', date_trunc('month', pk_today())::date, 14000, 'cash', 'Hammad', pk_today(), 'pending');
  insert into fee_receipts (student_id, fee_month, amount_pkr, method, paid_to, paid_on, status) values ('$s', (date_trunc('month', pk_today()) - interval '1 month')::date, 13000, 'cash', 'Hammad', pk_today(), 'accepted');
  insert into student_cnics (student_id, cnic) values ('$s', '37405-0000000-${s: -1}');
  insert into weekly_rides (student_id, weekday) values ('$s', 1); insert into day_rides (student_id, ride_date) values ('$s', $DAY);
  insert into ride_skips (student_id, skip_date) values ('$s', pk_today()), ('$s', $DAY);
  insert into seat_pauses (student_id, start_date, end_date, office_hold) values ('$s', pk_today(), pk_today() + 30, 'fee');
  insert into daily_assignments (student_id, assignment_date, driver_id) values ('$s', pk_today() - 1, '$DRIVER');
  insert into inbox_messages (user_id, kind, title, body) values ('$s', 'approved', 'Hello', 'Hello');
  insert into app_phones (token, user_id) values ('a-phone-address-$s', '$s');
  insert into incidents (reporter_id, kind) values ('$s', 'other');
  insert into app_errors (error_day, source, message, last_user) values (pk_today(), 'rider', 'Test ' || right('$s', 1), '$s');
  insert into admin_activity_log (action, details) select 'Approved student', jsonb_build_object('student_name', full_name, 'admin', 'x') from profiles where id = '$s';" | grep ERROR
done
q "insert into admin_activity_log (action, details) values ('Marked students', jsonb_build_object('count', 2, 'student_ids', jsonb_build_array('$GO', '$STAY')))" | grep ERROR
q "insert into imports (accounts, emails, changes) values ('[{\"id\": \"$GO\", \"kind\": \"rider\"}, {\"id\": \"$STAY\", \"kind\": \"rider\"}]', '[{\"id\": \"$GO\", \"to\": \"a@b.c\"}]', '[{\"t\": \"profiles\", \"k\": \"$GO\"}, {\"t\": \"profiles\", \"k\": \"$STAY\"}]')" | grep ERROR

# Every place in the database that still holds an id, whatever the column is called.
cat > "/tmp/ee_where_$$.sql" <<'SQL'
create or replace function pg_temp.places(p text) returns text language plpgsql as $$
declare t record; n int; found text := '';
begin
  for t in select c.oid::regclass as name from pg_class c join pg_namespace s on s.oid = c.relnamespace where c.relkind = 'r' and s.nspname in ('public', 'auth') order by c.relname loop
    execute format('select count(*) from %s x where x::text like $1', t.name) into n using '%' || p || '%';
    if n > 0 then found := found || t.name || ' '; end if;
  end loop;
  return btrim(found);
end $$;
SQL
places() { $P -f "/tmp/ee_where_$$.sql" -c "select pg_temp.places('$1')" 2>&1; }
before=$(places "$STAY"); name_before=$(places "Staying Student")
check "the test student is in many tables" "t" "$(q "select $(wc -w <<<"$(places "$GO")") >= 14")"

echo "--- Who may do it"
fails "signed out" "$(q "set role anon; select delete_my_account()")" "permission denied"
fails "without a login" "$(q "set role authenticated; select delete_my_account()")" "Please log in first"
fails "a student can't delete someone else" "$(as "$GO" "select erase_student('$STAY')")" "permission denied"
fails "office staff can't delete themselves here" "$(as "$STAFF" "select delete_my_account()")" "Only a student account"
fails "a driver can't" "$(as "$DRIVER" "select delete_my_account()")" "Only a student account"

echo "--- A student deletes their account"
check "works, also with an office pause, a skipped day and an unpaid fee" "" "$(as "$GO" "select delete_my_account()")"
check "nothing with their id but the kept record" "deleted_accounts" "$(places "$GO")"
check "nothing with their name but the kept fees" "deleted_accounts fee_payments" "$(places "Going Student")"
check "the login is gone" "0" "$(q "select count(*) from auth.users where id = '$GO'")"
check "both payments stay, with the name and amounts" "13000,14000" "$(q "select string_agg(amount::int::text, ',' order by fee_month) from fee_payments where student_name = 'Going Student' and student_id is null")"
check "so does the receipt nobody had checked" "14000 Hammad 1" "$(q "select unchecked_receipts -> 0 ->> 'amount' || ' ' || (unchecked_receipts -> 0 ->> 'paid_to') || ' ' || jsonb_array_length(unchecked_receipts) from deleted_accounts where id = '$GO'")"
check "their files are on the list to remove" "t" "$(q "select files_gone_at is null from deleted_accounts where id = '$GO'")"
check "the office's log keeps what was done" "1" "$(q "select count(*) from admin_activity_log where details ->> 'student_name' = 'Deleted account'")"
check "also in a list of several students" "[\"$STAY\"]" "$(q "select details -> 'student_ids' from admin_activity_log where action = 'Marked students'")"
check "the other student is untouched" "$before" "$(places "$STAY")"
check "and so is their name" "$name_before" "$(places "Staying Student")"
check "with their fees" "2" "$(q "select count(*) from fee_payments where student_id = '$STAY'")"
check "a second tap is harmless" "" "$(as "$GO" "select delete_my_account()")"
check "and keeps the record as it was" "Going Student" "$(q "select full_name from deleted_accounts where id = '$GO'")"
check "it hands the login back at the end" "$EMPTY f" "$(as "$EMPTY" "begin; select delete_my_account(); select auth.uid() || ' ' || is_privileged()::text::char(1); commit" | tail -1)"

echo "--- Someone who never paid"
check "leaves no name behind" "t" "$(q "select full_name is null and unchecked_receipts = '[]' from deleted_accounts where id = '$EMPTY'")"

echo "--- The office does it for someone who asked"
check "from the SQL editor" "" "$(q "select erase_student('$ASKED')")"
check "the login is gone" "0" "$(q "select count(*) from auth.users where id = '$ASKED'")"
fails "a wrong id for a driver" "$(q "select erase_student('$DRIVER')")" "Only a student account"

echo "--- Who sees the kept record"
check "a student sees none" "0" "$(as "$STAY" "select count(*) from deleted_accounts")"
check "or anyone else's kept fees" "0" "$(as "$STAY" "select count(*) from fee_payments where student_name is not null")"
fails "and can't write one" "$(as "$STAY" "insert into deleted_accounts (id) values (gen_random_uuid())")" "permission denied"
check "accounts staff do" "3" "$(as "$STAFF" "select count(*) from deleted_accounts")"

rm -f "/tmp/ee_where_$$.sql"
echo; echo "$pass passed, $fail failed"
