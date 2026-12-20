/**
 * Adds or removes the demo accounts and their sample data.
 *
 *   npm run demo:check    looks only: is the database ready, is a demo there?
 *   npm run demo:setup    adds three logins with sample data (run again for a fresh start)
 *   npm run demo:remove   takes all of it out again
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local
 * and never prints the key. Setup asks for the password in the terminal; it is
 * not shown, saved or logged. Only rows that belong to @demo.test accounts, or
 * that carry this script's own fixed ids, are ever deleted: plus any ride on a
 * sample run, because the run goes.
 */
import { createInterface } from 'node:readline/promises';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ACCOUNTS, buildDemoData, DEMO_DOMAIN, DEMO_PHOTOS, fixedIds, LOGINS } from './data.mjs';

const command = process.argv[2];
const skipQuestions = process.argv.includes('--yes');
const MIN_PASSWORD = 8;

/** Tables with rows that belong to a person, children before parents. */
const OWNED = [
  // First: taking a ride away also takes its copy out of daily_assignments.
  ['run_riders', 'student_id'], ['daily_assignments', 'student_id'], ['weekly_schedules', 'student_id'], ['ride_bookings', 'student_id'],
  ['ride_reminders', 'student_id'], ['ride_checks', 'student_id'], ['student_timetables', 'student_id'], ['ride_skips', 'student_id'],
  ['seat_pauses', 'student_id'], ['extra_ride_requests', 'student_id'], ['ride_ratings', 'student_id'], ['student_strikes', 'student_id'],
  ['fee_receipts', 'student_id'], ['fee_payments', 'student_id'], ['payments', 'student_id'], ['departure_selections', 'student_id'],
  ['help_messages', 'student_id'], ['whatsapp_messages', 'student_id'], ['ride_agreements', 'student_id'], ['bookings', 'student_id'],
  ['student_documents', 'student_id'], ['student_cnics', 'student_id'],
  ['incidents', 'reporter_id'], ['trip_events', 'driver_id'], ['van_locations', 'driver_id'], ['vehicle_checks', 'driver_id'],
  ['driver_leave_requests', 'driver_id'], ['vehicle_expenses', 'recorded_by'], ['vehicle_expenses', 'driver_id'], ['expenses', 'created_by'],
];
/** Rows with fixed ids that don't belong to a person. */
const FIXED = [['notifications', 'notification'], ['expenses', 'expense'], ['time_options', 'time']];
/** Removed last: people's rows point at them. */
const FIXED_LAST = [['coasters', 'coaster'], ['departure_groups', 'group']];
const ACCOUNT_TABLES = ['profiles', 'drivers', 'admin_users'];
const FILE_BUCKETS = ['fee-receipts', 'payment-proofs', 'appeal-evidence', 'expense-receipts', 'student-documents'];

const fail = (message) => {
  console.error(`\n${message}`);
  process.exit(1);
};
/** A table or bucket a newer database update adds: nothing to clean there yet. */
const notThere = (error) => ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(error?.code) || /not found|does not exist|schema cache/i.test(error?.message ?? '');

/** Waits out a short outage. Only for requests that are safe to send twice. */
async function steadyFetch(input, init = {}) {
  const repeatable = ['GET', 'HEAD', 'DELETE'].includes((init.method ?? 'GET').toUpperCase());
  for (let attempt = 1; ; attempt += 1) {
    const last = !repeatable || attempt === 5;
    try {
      const response = await fetch(input, init);
      if (response.status < 502 || last) return response;
    } catch (error) {
      if (last) throw error;
    }
    if (attempt === 1) console.log('The database is slow to answer. Trying again…');
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
}

function connect() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) fail('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.');
  return { url, key, host: new URL(url).host, db: createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: steadyFetch } }) };
}

async function askYes(question) {
  if (skipQuestions) return;
  if (!process.stdin.isTTY) fail('Run this in a terminal window, so it can ask before changing anything.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`${question} Type yes to continue: `);
  prompt.close();
  if (answer.trim().toLowerCase() !== 'yes') fail('Stopped. Nothing was changed.');
}

/**
 * Reads lines without showing them. Hiding starts before the first question and
 * ends after the last one, so text typed or pasted early never appears either.
 */
async function hidden(questions) {
  const { stdin, stdout } = process;
  const lines = [];
  let typed = '';
  let waiting = null;
  const next = () => {
    if (!waiting || !lines.length) return;
    const resolve = waiting;
    waiting = null;
    stdout.write('\n');
    resolve(lines.shift());
  };
  const stop = () => {
    stdin.off('data', onData);
    stdin.setRawMode(false);
    stdin.pause();
  };
  const onData = (chunk) => {
    for (const char of chunk) {
      if (char === '\u0003') {
        stop();
        stdout.write('\n');
        fail('Stopped. Nothing was changed.');
      } else if (char === '\r' || char === '\n') {
        lines.push(typed);
        typed = '';
      } else if (char === '\u007f' || char === '\b') typed = typed.slice(0, -1);
      else if (char >= ' ') typed += char;
    }
    next();
  };
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.on('data', onData);
  stdin.resume();
  const ask = (label) =>
    new Promise((resolve) => {
      stdout.write(label);
      waiting = resolve;
      next();
    });
  try {
    return await questions(ask);
  } finally {
    stop();
  }
}

async function choosePassword() {
  if (process.env.DEMO_PASSWORD) return process.env.DEMO_PASSWORD;
  if (!process.stdin.isTTY) fail('Run this in a terminal window, so it can ask for the password.');
  return hidden(async (ask) => {
    console.log('\nChoose one password for the three demo logins. Use a new one, not a password you use anywhere else.');
    for (;;) {
      const password = await ask('Password (hidden): ');
      if (password.length < MIN_PASSWORD) {
        console.log(`Use at least ${MIN_PASSWORD} characters.`);
        continue;
      }
      if ((await ask('Same again:        ')) === password) return password;
      console.log('Those did not match. Try again.');
    }
  });
}

/** Every demo account in the project: only addresses on the demo domain. */
async function demoUsers(db) {
  const found = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list the accounts: ${error.message}`);
    found.push(...data.users.filter((user) => user.email?.toLowerCase().endsWith(`@${DEMO_DOMAIN}`)));
    if (data.users.length < 1000) return found;
  }
}

async function removeRows(db, table, column, ids) {
  if (!ids.length) return 0;
  const { error, count } = await db.from(table).delete({ count: 'exact' }).in(column, ids);
  if (error && !notThere(error)) throw new Error(`Could not clear ${table}: ${error.message}`);
  return count ?? 0;
}

/** Sample stops that a real run goes to stay: riders are relying on them. */
async function removeStops(db) {
  const stops = fixedIds('stop');
  const { data, error } = await db.from('run_stops').select('pickup_point_id').in('pickup_point_id', stops);
  if (error && !notThere(error)) throw new Error(`Could not check which stops are in use: ${error.message}`);
  const used = new Set((data ?? []).map((row) => row.pickup_point_id));
  return { rows: await removeRows(db, 'pickup_points', 'id', stops.filter((id) => !used.has(id))), kept: used.size };
}

async function removeFiles(db, userIds) {
  for (const bucket of FILE_BUCKETS) {
    for (const id of userIds) {
      const { data } = await db.storage.from(bucket).list(id, { limit: 1000 });
      if (data?.length) await db.storage.from(bucket).remove(data.map((file) => `${id}/${file.name}`));
    }
  }
}

async function removeDemo(db) {
  const users = await demoUsers(db);
  const ids = users.map((user) => user.id);
  let rows = 0;
  await removeFiles(db, ids);
  rows += await removeRows(db, 'run_riders', 'run_id', fixedIds('run'));
  for (const [table, column] of OWNED) rows += await removeRows(db, table, column, ids);
  rows += await removeRows(db, 'run_trips', 'run_id', fixedIds('run'));
  rows += await removeRows(db, 'runs', 'id', fixedIds('run'));
  for (const [table, kind] of FIXED) rows += await removeRows(db, table, 'id', fixedIds(kind));
  // A real trip or cost put on a sample van keeps its row and loses the van.
  for (const table of ['daily_assignments', 'vehicle_expenses']) {
    const { error } = await db.from(table).update({ coaster_id: null }).in('coaster_id', fixedIds('coaster'));
    if (error && !notThere(error)) throw new Error(`Could not clear ${table}: ${error.message}`);
  }
  for (const table of ACCOUNT_TABLES) rows += await removeRows(db, table, 'id', ids);
  const stops = await removeStops(db);
  rows += stops.rows;
  for (const [table, kind] of FIXED_LAST) rows += await removeRows(db, table, 'id', fixedIds(kind));
  for (const user of users) {
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw new Error(`Could not delete ${user.email}: ${error.message}`);
  }
  return { accounts: users.length, rows, kept: stops.kept };
}

async function liveRoutes(db) {
  const { data, error } = await db.from('routes').select('id, name, price').order('name');
  if (error) throw new Error(`Could not read the routes: ${error.message}`);
  return data;
}

async function addDemo(db, password) {
  const routes = await liveRoutes(db);
  const ids = {};
  for (const account of ACCOUNTS) {
    const { data, error } = await db.auth.admin.createUser({
      email: account.email,
      password: LOGINS[account.key] ? password : crypto.randomUUID(), // sample people can't be signed in to
      email_confirm: true,
      user_metadata: { full_name: account.name, demo: true, ...(account.kind === 'driver' ? { account_type: 'driver' } : {}) },
    });
    if (error) throw new Error(`Could not create ${account.email}: ${error.message}`);
    ids[account.key] = data.user.id;
  }
  // Every new account gets an empty student profile; staff don't need one.
  await removeRows(db, 'profiles', 'id', ACCOUNTS.filter((account) => ['admin', 'driver'].includes(account.kind)).map((account) => ids[account.key]));

  // The applicants' CNIC photos: the logo stands in for a card.
  const picture = readFileSync(new URL('../../public/brand/emblem.png', import.meta.url));
  for (const account of ACCOUNTS.filter((item) => item.kind === 'applicant')) {
    for (const kind of DEMO_PHOTOS) {
      const { error } = await db.storage.from('student-documents').upload(`${ids[account.key]}/sample-${kind}.png`, picture, { contentType: 'image/png' });
      if (error) throw new Error(`Could not save the sample photos: ${error.message}`);
    }
  }

  let saved = 0;
  for (const { table, rows, onConflict } of buildDemoData({ now: new Date(), ids, routes })) {
    for (let i = 0; i < rows.length; i += 200) {
      const part = rows.slice(i, i + 200);
      const { error } = onConflict ? await db.from(table).upsert(part, { onConflict }) : await db.from(table).insert(part);
      if (error) throw new Error(`Could not save ${table}: ${error.message}`);
    }
    saved += rows.length;
  }
  return saved;
}

/** Compares the rows with the live tables. Reads only. */
async function checkDemo({ db, url, key }) {
  const response = await steadyFetch(`${url}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!response.ok) throw new Error(`The database did not answer (${response.status}). Wait a minute and run this again.`);
  const { definitions } = await response.json();
  const ids = Object.fromEntries(ACCOUNTS.map((account, i) => [account.key, `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`]));
  const problems = [];
  let total = 0;
  for (const { table, rows } of buildDemoData({ now: new Date(), ids, routes: await liveRoutes(db) })) {
    const live = definitions[table];
    total += rows.length;
    if (!live) {
      problems.push(`${table}: this table isn't in the database`);
      continue;
    }
    const columns = new Set(rows.flatMap((row) => Object.keys(row)));
    for (const column of columns) if (!live.properties[column]) problems.push(`${table}.${column}: this column isn't in the database`);
    for (const column of live.required ?? []) {
      if (live.properties[column].default === undefined && !columns.has(column)) problems.push(`${table}.${column}: needs a value`);
      else if (columns.has(column) && rows.some((row) => row[column] == null)) problems.push(`${table}.${column}: can't be empty`);
    }
  }
  return { problems, total, existing: (await demoUsers(db)).length };
}

const link = connect();
console.log(`Database: ${link.host}`);
try {
  if (command === 'check') {
    const { problems, total, existing } = await checkDemo(link);
    console.log(existing ? `A demo is set up now (${existing} accounts).` : 'No demo accounts are there now.');
    if (problems.length) fail(`Not ready:\n- ${problems.join('\n- ')}`);
    console.log(`Ready: ${ACCOUNTS.length} accounts and ${total} sample rows fit the database. Nothing was changed.`);
  } else if (command === 'setup') {
    const { problems } = await checkDemo(link);
    if (problems.length) fail(`The database isn't ready, so nothing was changed:\n- ${problems.join('\n- ')}`);
    await askYes('This adds the demo accounts and sample data, replacing any earlier demo.');
    const password = await choosePassword();
    console.log('\nWorking, about a minute…');
    await removeDemo(link.db);
    try {
      const saved = await addDemo(link.db, password);
      console.log(`Done: ${ACCOUNTS.length} accounts and ${saved} sample rows.\n`);
    } catch (error) {
      await removeDemo(link.db);
      throw new Error(`${error.message}\nEverything added so far was taken out again.`);
    }
    for (const [role, login] of Object.entries(LOGINS)) console.log(`  ${role.padEnd(8)} ${login.email.padEnd(20)} ${login.path}`);
    console.log('\nAll three use the password you just chose. After the call, run: npm run demo:remove');
  } else if (command === 'remove') {
    await askYes('This removes every demo account and its sample data.');
    const { accounts, rows, kept } = await removeDemo(link.db);
    console.log(`Removed ${accounts} accounts and ${rows} rows. Real accounts were not touched.`);
    if (kept) console.log(`Kept ${kept} stop${kept === 1 ? '' : 's'}: your own runs use them. Change those under Admin › Setup › Runs.`);
  } else fail('Use: npm run demo:check, npm run demo:setup or npm run demo:remove');
} catch (error) {
  fail(error.message);
}
