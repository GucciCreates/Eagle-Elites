#!/usr/bin/env bash
# The sign-up reminder (20270104000000_signup_reminders.sql), against the
# database import_setup.sh builds. supabase/tests/run.sh runs both.
P="psql -d ops -tAq"
pass=0; fail=0
q() { $P -c "$1" 2>&1; }
check() { if [[ "$3" == "$2" ]]; then pass=$((pass+1)); echo "PASS  $1"; else fail=$((fail+1)); echo "FAIL  $1: expected [$2] got [$3]"; fi; }
id() { printf 'e5000000-0000-0000-0000-%012d' "$1"; }
A=$(id 1); B=$(id 2); C=$(id 3)
# The accounts are made at noon on 7 February in Pakistan. The tests move the clock.
at() { q "select queue_unfinished_signups('$1+05')" >/dev/null; }
has() { q "select count(*) from inbox_messages where kind = 'unfinished' and user_id = '$1'"; }
said() { q "select title || ' | ' || body || ' | ' || url from inbox_messages where kind = 'unfinished' and user_id = '$1'"; }
reset() { q "delete from inbox_messages where kind = 'unfinished'"; }
q "insert into auth.users values ('$A'), ('$B'), ('$C');
insert into profiles (id, full_name, status, role, created_at) values ('$A', 'Stopped One', 'incomplete', 'student', '2027-02-07 07:00'), ('$B', 'Stopped Two', 'payment_pending', 'student', '2027-02-07 07:00'), ('$C', 'Waiting Three', 'pending', 'student', '2027-02-07 07:00')" | grep ERROR

at "2027-02-08 11:59"; check "nothing on the first day" "0 0" "$(has "$A") $(has "$B")"
at "2027-02-08 12:01"; check "one after a day" "1 1" "$(has "$A") $(has "$B")"
check "not to someone the office is checking" "0" "$(has "$C")"
check "says what is missing: details" "Finish your sign-up | You made your account. Next, add your details and your CNIC photos. It takes about five minutes. | /dashboard" "$(said "$A")"
check "or only the photos" "Only your CNIC photos are left | The office can check your application once your CNIC photos are in. | /dashboard" "$(said "$B")"
at "2027-02-08 12:06"; q "update profiles set status = 'payment_pending' where id = '$A'"; at "2027-02-10 12:00"
check "only ever one each" "1 1" "$(has "$A") $(has "$B")"
reset; at "2027-02-14 12:01"; check "never to an old account" "0 0" "$(has "$A") $(has "$B")"
at "2027-02-10 08:59"; check "not before 9 in the morning" "0" "$(has "$A")"
at "2027-02-10 21:00"; check "not after 9 at night" "0" "$(has "$A")"
at "2027-02-10 20:59"; check "until then, yes" "1" "$(has "$A")"
out=$(q "set role authenticated; set request.jwt.claim.sub = '$A'; select queue_unfinished_signups()")
[[ "$out" == *"permission denied"* ]] && out=refused; check "students can't start it" "refused" "$out"
echo; echo "$pass passed, $fail failed"
