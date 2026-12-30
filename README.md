# Eagles Elite Portal

> **Rebuilding (from 2026-12-22):** the student, office and driver dashboards were removed to be designed again from zero, one at a time. The new student dashboard is built (see [Student dashboard](#student-dashboard)); the office comes next, then the driver. What works now: the website, sign-up and sign-in, CNIC photos (`/onboarding/photos`), the student dashboard (`/dashboard`), the office's New students page (`/admin/dashboard`), and a holding page for drivers. The sections below about daily operations, bookings, fees, punctuality and safety describe the old dashboards; their code is on the branch `before-dashboard-rebuild`.

## Student dashboard

Approved by the owner on 2026-12-22; the mock-up is `docs/student-mockup/index.html`. Two pages, in `components/student/`:

- **Rides.** On the first visit a student picks an arrival and a departure for each weekday, only from the times the office has set. After that they see the next ride, the two deadlines and their week, and can change one day or every week, or say "Not coming". An arrival has its own stops with a time each: the student sees only their own, with a link to get on somewhere else, and chooses another if that arrival misses it. A departure is only a time: the office arranges the vans.
- **Departure.** Only the ride home: the next day whose departure is still to come, and one tap on a time saves it for that day, with Undo. After the deadline only "No ride home" is left. The week under it opens another day. "Every week" is changed under Rides.
- **Fees.** Amount, status, dates and history, with two actions: upload a receipt, or say who got the cash. The office confirms each payment.

`20270101000000_student_rides.sql` adds the tables (`ride_times`, `ride_time_stops`, `weekly_rides`, `day_rides`) and the setting `rides` in `app_settings`: `arrival_cutoff` (the day before, default 17:00), `departure_cutoff` (same day, default 10:00) and `days` (weekdays with rides, default Monday to Friday). Students write only through `save_ride()` and `save_ride_week()`, which check the deadlines. After a deadline only "Not coming" is left. The rules are tested in `supabase/tests/rides_test.sh`; its rollback is in `supabase/rollback/`.

**Delete my account** is in the menu behind the student's initials. `20270102000000_delete_account.sql` adds `delete_my_account()` for students and `erase_student(id)` for the office (SQL editor only). Both remove the login and everything about the student at once, and keep the fee list with the name; `/api/cron/tick` then removes their files. Tested in `supabase/tests/delete_account_test.sh`. See step 3 in [docs/phone-apps.md](docs/phone-apps.md).

**Unfinished sign-ups.** A day after someone makes an account and stops, `/api/cron/tick` sends one reminder by email (and to the phone app when alerts are on) saying what is missing: `20270104000000_signup_reminders.sql`, one per account, 9 AM to 9 PM, never to accounts older than a week. The office page lists them under “Didn’t finish signing up” with a WhatsApp or email button.

**Office roles.** `20270105000000_office_roles.sql` makes the database hold the limits, not only the screens: only owners change the bank account and delete reports; accounts staff can’t approve students; receipt pictures are for accounts, passport photos for operations; a driver opens the photos of their own riders only. It can be applied on its own, before the other 2027 migrations. Tests: `supabase/tests/office_roles_test.sh`.

**Phone alerts** in the Android app: joining news, payments accepted or sent back, the fee day, and changed ride times. `20270103000000_phone_alerts.sql` keeps each app phone's address (`app_phones`) and writes the messages; `lib/push/app-phones.ts` sends them through Firebase. Tested in `supabase/tests/phone_alerts_test.sh`. How to switch them on: [docs/phone-apps.md](docs/phone-apps.md).

`20270101000000_student_rides.sql` adds no times. The office's real stops and times for the 2nd, 3rd and 4th arrivals are in `docs/arrival-stops.csv`, copied from its booking forms on 2026-12-23; the last column says what the office still has to check, and the morning stops are missing. Until the office has added arrival times with stops and departure times, students see "The office is adding the ride times" and only Fees works.

Student transport enrollment and operations portal built with Next.js, Supabase, and Vercel. The application supports public route discovery, student onboarding and application review, student schedules, and admin operations. Product context and roadmap are in [docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md).

## iPhone and Android app

`mobile/` packs the student pages into a phone app for the App Store and Google Play. The roadmap, the store
rules and the commands are in [docs/phone-apps.md](docs/phone-apps.md).

## Repository layout

```text
app/                 Next.js routes, layouts, styles, and API handlers
components/           Shared UI grouped by feature (admin, auth, marketing, onboarding)
lib/                  Auth, Supabase, dates, uploads, pricing, and notification helpers
docs/                 Product brief and project documentation
supabase/migrations/  Database migrations; preserve timestamped filenames
supabase/rollback/    Explicit rollback scripts for matching migrations
public/               Static assets used by the application
```

## Local setup

1. Use Node.js compatible with the installed Next.js version.
2. Copy `.env.example` to `.env.local` and fill in the values for your Supabase project. Keep `.env.local` and all real credentials out of Git.
3. Install dependencies and start the development server:

   ```bash
   npm ci
   npm run dev
   ```

4. Open <http://127.0.0.1:3000>.

For a production build, run `npm run lint`, `npm run build`, then `npm start`.

## Environment variables

| Variable | Required for | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | App and public route fares | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser auth and public route fares | Publishable/anon key; database access must be protected by RLS |
| `NEXT_PUBLIC_SITE_URL` | Optional | Public address for share previews, sitemap and canonical links; on Vercel it defaults to the production domain |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin and scheduled jobs | Keep secret; never prefix with `NEXT_PUBLIC_` |
| `CRON_SECRET` | Fee reminder and plan-tomorrow crons | Long random secret used to authorize scheduled requests |
| `WHATSAPP_TOKEN` | WhatsApp notifications | Meta WhatsApp Cloud API token |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp notifications | Phone number ID from WhatsApp Manager |
| `WHATSAPP_TEMPLATE_LANG` | Optional | Defaults to `en` |
| `WHATSAPP_API_VERSION` | Optional | Defaults to `v21.0` in the current integration |
| `WHATSAPP_TEMPLATE_*` | Optional | Override the template names listed below |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Google Maps on the live maps | Browser key, limited to this site; see [docs/GOOGLE_MAPS_SETUP.md](docs/GOOGLE_MAPS_SETUP.md). Without it the app shows its own drawing |
| `FIREBASE_SERVICE_ACCOUNT` | Alerts in the phone app | The whole key file from the Firebase project; keep secret. Without it no app phone gets alerts |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Phone trip alerts | Web Push public key; the "Trip alerts on this phone" card only appears when it's set |
| `VAPID_PRIVATE_KEY` | Phone trip alerts | Web Push private key; keep secret |
| `VAPID_SUBJECT` | Phone trip alerts | `mailto:` address or `https://` site URL push services can contact; falls back to `NEXT_PUBLIC_SITE_URL` |

WhatsApp credentials are optional for core portal use. The fee reminders and notification endpoints require their server-side credentials to be configured.

## Landing page and branding

The public homepage (`app/page.tsx`, `components/marketing/`) shows live route fares, seats left, pickup areas and institutions from Supabase. It refreshes about once a minute and falls back to built-in lists if the database can't be reached. Visitors can sign up with Google or email, and signed-in visitors are offered a link to their dashboard.

- **Logo:** the official seal, as a white circle on a transparent square. `public/brand/logo.png` (512 px) and `emblem.png` (192 px) are used across the site; `app/icon.png`, `app/favicon.ico`, `app/apple-icon.png` and `public/icons/` are the tab, home-screen and notification icons. To change the logo, replace all of them under the same names.
- **Contacts, legal name, address:** edit `lib/brand.ts`; the landing page, login screens and search-engine data all read from it.
- **Fees shown in the fare calculator** come from `lib/onboarding/pricing.ts`. Keep it in step with `public.onboarding_amount_due()` in the database.
- **Google sign-in** must be enabled in Supabase; see [docs/GOOGLE_OAUTH_SETUP.md](docs/GOOGLE_OAUTH_SETUP.md).
- **Sign-up and password-reset emails** need a custom email sender, the right redirect URLs and the branded templates. Student messages can go by email too; see [docs/AUTH_SETUP.md](docs/AUTH_SETUP.md).

## Security model

- **Route protection:** `proxy.ts` (Next 16's replacement for `middleware.ts`) verifies the Supabase session before `/dashboard`, `/onboarding/*`, `/admin/*` and `/driver/*` render, and redirects signed-out visitors to the right login. It does no database lookups, by design.
- **Authorization** (who can read or change which rows) is enforced by Postgres row-level security and triggers in `supabase/migrations/`. Dashboards also check the role in the browser as a fallback.
- **Drivers** read their roster only through `driver_trip_roster(date)` (name, institution, last 4 CNIC digits for their own trips), not the `profiles` table.
- **API routes** validate input with `lib/api/validate.ts` and return errors as `{ ok: false, error }`. The cron secret is compared in constant time.
- **Passwords:** minimum 8 characters (`PASSWORD_MIN_LENGTH` in `lib/auth/form.ts`). Set the same value in Supabase → Authentication → Policies → Minimum password length.
- The full audit and remaining items are in [docs/AUDIT.md](docs/AUDIT.md).

## Design system

- **Colours** live in `app/globals.css` under `@theme`. Tailwind's `yellow-*` and `zinc-*` scales are re-tuned to the Eagles Elite gold and blue-black, so existing classes stay on-brand. Change a colour there, not in individual pages.
- **Shared styles:** `ee-card`, `ee-inset`, `ee-input`, `ee-label`, `ee-btn` + `ee-btn-primary`/`ee-btn-secondary`, `ee-chip`, `ee-tabbar`, `ee-eyebrow`. The admin light theme has overrides for each.
- **Motion:** `ee-enter` (fade up on mount; add `key` to replay on tab change), `ee-stagger` (children one after another), `ee-reveal` (on scroll, CSS-only), `ee-pop` (menus), `ee-lift` (hover), `ee-skeleton` (loading). All are switched off for visitors who prefer reduced motion.
- **Icons:** `components/ui/icons.tsx` (`<Icon name="bus" />`, `<IconTile name="wallet" />`). Use these instead of emoji.
- **Loading screens:** `components/ui/brand-loader.tsx`.

## Database migrations

Migration files are kept in `supabase/migrations/` with their existing timestamped names. Apply them to the intended Supabase project in migration order, review each migration before applying it, and take a database backup before any schema change. In particular, `20261010_rebuild_departure_schema.sql` drops and recreates departure tables and removes/re-adds a profile column; do not run it against data that must be preserved without a reviewed migration plan.

`20261127000000_driver_roster_privacy.sql` limits what drivers can read about students, and `20261127010000_tighten_student_policies.sql` removes student deletes on schedules/departure choices and hides the vehicle list from signed-out visitors; their rollbacks are in `supabase/rollback/`. The later migrations cover RLS hardening, application settings, time options, WhatsApp opt-in/logging, and onboarding updates. The security rollback script is in `supabase/rollback/`; use it only when intentionally reverting its matching migration.

### Daily operations (driver and admin tools)

Two migrations switch on the operations features. Apply them in order, after a backup; each has a rollback in `supabase/rollback/` and both were tested on a local Postgres copy (`supabase/tests/ops_migrations_test.sh`).

1. `20261127030000_driver_operations.sql`: trip updates and problem reports (`trip_events`), the daily vehicle check (`vehicle_checks`) and the pickup-order roster function (`driver_trip_stops`).
2. `20261127040000_admin_operations.sql`: "not riding" days (`ride_skips`; marking a day frees that day's unmarked seat), automatic cancellation of unmarked trips when a holiday is added, the `operations` settings row, and staff roles (`admin_users.staff_role`: owner, operations, accounts). Every existing admin starts as **owner**, so nothing changes until an owner sets roles in **Staff Roles**.

Until they are applied the screens still load and say that the feature needs the database update.

A third migration, `20261202000000_driver_app_v2.sql` (rollback in `supabase/rollback/`, tested in the same script), backs the new driver app:

- `driver_trip_stops` also returns each student's phone number, for the Call button. It does so only for today's trips, so the "Tomorrow" list shows no numbers.
- `vehicle_expenses`: fuel and repair costs. Drivers can add their own fuel and repair entries from the last 7 days, with an optional receipt photo in the private `expense-receipts` storage bucket. Staff see and manage all entries.
- `driver_leave_requests`: drivers ask for days off; staff approve or decline.

Without it the driver app still runs trips; Call shows "No number", and Fuel and Day off say they need the database update.

The driver app is one map with a sheet over it. Nothing has to be started or checked first: the shift for this time of day is open, every rider who hasn't skipped counts as Present, and the driver taps only the ones who didn't come. **Next Stop** saves that stop and tells the next riders on WhatsApp that the van is coming; **Ping Stop (Arrived)** tells the riders here. Pulling the sheet up shows the whole shift and the day's other shifts. A return has one sheet per campus gate and no taps at the drop-offs. The menu holds the van check, dark or daylight screen, fuel, problems, tomorrow and leave. Taps made without signal are kept on the phone and sent later with their own time.

What each piece does:

- **Plan a Day** (admin): builds a day's trips from weekly schedules, each rider in their route's usual vehicle with its usual driver. It never replaces a trip set by hand and leaves out "not riding" days. Preview first, then publish.
- **Nightly auto-publish**: `/api/cron/plan-tomorrow` runs at 16:30 UTC (9:30 PM Pakistan time) and publishes tomorrow's plan. Needs `CRON_SECRET`. It can be switched off in **Settings → Daily operations**. On Vercel's Hobby plan cron times are approximate.
- **Morning checklist** (admin overview): driver problem reports (with "Mark handled"), failed vehicle checks, overfull vehicles, students without a trip, unconfirmed seats, vehicles in maintenance, drivers without a vehicle and applications waiting more than 48 hours.
- **Booked but didn't come** (Attendance tab, "Needs you", Students and the nightly summary): students who missed 3 booked days in a row, or at least half of 4+ booked days in the last 21 days. Days called off in time don't count. After 3 in a row the app asks the student "Still riding?"; "No" takes their booked rides away. Staff can clear a flag or stop the rides.
- **Driver app**: vehicle check, trip status buttons ("left", "arriving", "arrived"), problem reports, an "I'm here" message to a single student, and attendance that is saved offline and sent when signal returns.
- **Trip WhatsApp messages**: status updates go to opted-in riders who are not marked absent. Each message is a paid WhatsApp conversation; switch them off in **Settings → Daily operations** (`trip_whatsapp`).
- **Not riding** (student home): the next 14 days; tomorrow closes at the cutoff (default 9:00 PM, changeable in Settings). The database enforces the window.

### Student app v2

`20261203000000_student_app_v2.sql` adds three student features. Apply it after a backup; its rollback is in `supabase/rollback/` and it was tested on a local Postgres copy (`supabase/tests/ops_migrations_test.sh`). Until it is applied, these cards say they need the database update and the rest of the student app works.

- **Pause my seat** (`seat_pauses`): a student is left out of the daily plan for a date range (up to 120 days, starting tomorrow, or the day after once the cutoff has passed). Starting a pause frees unmarked seats in that range. A pause does **not** change the monthly fee.
- **Rate the ride** (`ride_ratings`): stars, issue tags and a note for a trip in the last 3 days that the student was on. The driver and vehicle are filled in by the database. Only admins can read ratings; drivers cannot.
- **Payment receipts** (`fee_receipts` and the private `fee-receipts` storage bucket): a student submits a month's fee as **online** (transaction ID and slip) or **cash** (who took it, slip optional), with the date paid. It waits as *pending* until accounts staff accept or reject it in Money › Receipts; accepting records the payment.

### CNIC sign-up and own fee dates

`20261221000000_cnic_and_own_fee_dates.sql` (rollback in `supabase/rollback/`):

- **Sign-up** asks for a CNIC number, mobile, Female / Male, and a parent or guardian's name, relation and mobile. No payment and no reservation fee.
- **CNIC photos** (`student_documents`, private `student-documents` bucket) are added from the student dashboard: own and guardian's, front and back, plus an optional uni card. Full numbers are in `student_cnics`, one account per CNIC. Only the student, owners and operations staff can read either.
- **Review:** each photo is accepted or sent back on its own (`review_document`). Approval sets the first riding day (`fee_start_date`).
- **Fees** follow that day (`fee_due_date`, `lib/fees.ts`). `fee_grace_days` is the days to pay. Nothing stops by itself: the office gives more time or pauses rides (`pause_rides_for_fee`) in Money › Fees. Paying in full lifts the pause.

### Announcement read state

`20261209000000_notification_reads.sql` adds `notification_reads`: one row per user with the time of the newest announcement they have opened, readable and writable only by that user (rollback in `supabase/rollback/`). The student app counts announcements after it as unread and tags them **New**, so the count follows the student across phones. Until it is applied, the app keeps this in the browser only, as before.

### Departure slot cutoff

`20261209010000_departure_slot_cutoff.sql` makes the database refuse a student's departure-slot choice for today from 10:00 AM Pakistan time (and for past dates), the same cutoff the student app shows. Staff can still change slots at any time. It replaces only `departure_selections_guard`; its rollback in `supabase/rollback/` restores the previous version.

### Phone trip alerts (push)

`20261209030000_push_subscriptions.sql` adds `push_subscriptions` (one row per phone that turned on alerts, own rows only; rollback in `supabase/rollback/`). Riders turn alerts on in **Me → Trip alerts on this phone**; the driver app's trip updates (on the way, delays) and rider pings (you're next, your ride is here) then arrive as phone notifications as well as WhatsApp. Push is free, so it doesn't depend on the trip-WhatsApp switch.

To switch it on: apply the migration, generate keys once with `npx web-push generate-vapid-keys`, and set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` in Vercel, then redeploy. Android (Chrome) works in the browser; on iPhone (iOS 16.4+) riders must first add the app to the home screen, and the card tells them how. Phones that uninstall are removed automatically the next time a send fails with "gone".

## WhatsApp templates

Students receive messages only when opted in. Configure and get Meta approval for the templates before enabling the relevant notifications. Current template defaults:

| Event | Default template | Variables |
|---|---|---|
| Application approved | `ee_application_approved` | Name |
| Application needs changes | `ee_application_needs_fix` | Name, reason |
| Fee due | `ee_fee_due` | Name, amount, due date |
| Fee overdue | `ee_fee_overdue` | Name, amount |
| Holiday notice | `ee_holiday_notice` | Date, reason |
| Vehicle assignment | `ee_vehicle_assignment` | Name, date, vehicle, driver, contact |
| Announcement | `ee_announcement` | Title, message |
| Test | `hello_world` | Meta sample template |

Configure `WHATSAPP_TEMPLATE_LANG` and the optional `WHATSAPP_TEMPLATE_*` overrides if your approved names or language differ. Attempts are recorded in the `whatsapp_messages` table; missing WhatsApp configuration causes notification attempts to be skipped.

## Admin app and punctuality rules

The admin dashboard has five sections: **Today** (a "Needs you" inbox and the
morning checklist), **People** (students, applications, messages, punctuality,
safety, drivers, driver ratings, demand), **Trips** (plan, extra rides, assignments, attendance, departures,
schedule, driver leave, holidays), **Money** (fees, payment receipts, expenses,
clean month, pricing) and **Setup**. Phones get a bottom bar; desktops a sidebar.
Operations staff don't see receipts, the clean-month list, fees or pricing.

Punctuality score (migrations `20261204000000_admin_app_v2.sql` and
`20261215000000_score.sql`, rules in `lib/punctuality.ts`):

- The van waits `wait_minutes` (default 3) after the driver taps "Ping Stop (Arrived)". If
  it came early, the wait starts at the stop's own time.
- The driver app saves everyone at a stop as boarded when the van arrived, so it no longer
  gives "kept the van waiting" by itself. A rider the driver forgot to mark counts as Present.
- Every student starts each month at 100. Not at the stop −10, kept the van waiting −5,
  cancelled after the cutoff −5 (two free emergency cancels a month, reason needed).
  Nothing is lost when the van was more than 5 minutes late, or for missing the return van.
- `student_strikes` holds one row each time, with points 1 or 0.5 for 10 or 5 off.
- Under 70 the student is warned; under 50 they go on the office's "Needs you" list to
  call. Seats are never paused automatically.
- Students appeal once from the app; the office forgives or keeps it.
- Messages go to students only, never parents. Scores are private.
- Clean month = a score of 70 or more and the fee that came due that month paid within `fee_grace_days` (default 3) of the student's own fee date.
  The discount (`clean_month_discount_pkr`) stays blank until the owner sets it, and is
  applied by hand.

## Safety and seats

Migration `20261205000000_safety_and_seats.sql` (rollback in `supabase/rollback/`):

- **Live van.** While a trip runs, the driver app shares the van's position (one row per
  driver in `van_locations`, overwritten, removed when the trip ends; no history). Riders on
  that van today see it for 10 minutes after the last update; nobody else but staff. Maps are
  free OpenStreetMap links and embeds. Set each stop's location in Setup › Stops
  (paste a Google Maps link or "lat, lng"); then the student app shows how far the van is
  and "Leave now" based on how long they take to walk to the stop.
  `20261208000000_van_location_trip_gate.sql` ties this to the trip: a location is only
  accepted and shown while the driver's latest update for that day and leg is On the way,
  Arriving or a problem (a van with a problem stays on the map). Arrived removes it, and a
  late upload after that is refused.
  Whether a trip is running is only told to staff, that driver, or a rider on that van that
  day; anyone else just gets "no".
- **Stops and sign-up areas.** Setup › Stops is where the office adds a stop (name, campus,
  location), renames it, moves it to another campus, hides it or deletes it, and the
  same for the areas students choose at sign-up (with their order). A hidden stop is no
  longer offered to new riders, new runs or the home page; riders and runs that use it
  keep it. A stop that riders use can't be deleted (the database refuses), only hidden.
  Needs `20261216000000_stop_setup.sql`; until then the tab can add stops and manage
  areas, but hiding (and maybe changing or deleting) stops waits for it.
- **Extra rides (seat swap).** Active students ask for a seat on a day they don't usually
  ride (Book › Need an extra day?). The first one waiting on that route gets a seat when
  the plan has room, or the moment a rider marks that day "not riding" or pauses. Regular
  riders always come first; seats an admin removes or a holiday cancels aren't given away.
  The app never sets a price.
- **Extra-day fees.** Some extra days are charged and some aren't, so staff add a fee to a
  single request in Trips › Extra rides (leave it empty for no fee) and tap "Mark paid"
  once it's collected. The student sees the fee under Book; only staff can set or change
  it. Unpaid fees for days already ridden show at the top of the tab and in "Needs you",
  and the tab shows the month's total collected. Kept apart from monthly fees
  (`fee_payments`). Needs `20261206000000_extra_day_fees.sql`.
- **SOS and safety reports.** Students: Home › Safety and SOS (Police 15, Rescue 1122, call
  the office, SOS with location, private reports). Drivers' accident and breakdown reports
  are logged too. Staff handle them in People › Safety. A report about a driver is never
  shown to that driver.
- **Driver checks.** Staff enter the dates they checked a driver's ID, licence (and
  expiry) and police check. Riders see "ID checked", "Licence valid" and "Police check"
  badges plus the driver's rating, never the dates or documents (`my_driver()`).
- **Ride rules.** New students accept the rules at sign-up; existing students accept once
  in the app (`ride_agreements`, text in `lib/ride-agreement.ts`). Bump
  `RIDE_AGREEMENT_VERSION` when the wording changes.
- **Payment reference.** Fee reminders now include each student's payment reference next to
  the amount, and receipts in Money › Receipts show it for matching.

## Booking rides

The office sets the times (Setup › Times or Setup › Runs). For each time it can choose
the weekdays it runs (for example, no 3rd departure on Fridays). Under **Book**, a
student sets one pickup and one return per weekday, then books them for a day, a
week, a month or the whole semester (`book_rides()` in
`20261222000000_longer_bookings.sql`). The monthly fee is the same for all four.

- A booking is confirmed right away and simply ends on its last day.
- No ride booked for a day = no seat that day, and there's no seat limit per time. When
  a run has more bookings than seats, the office sees it under "Needs you" and Weekly schedule.
- A new booking replaces the old one for its dates, but keeps days the student changed or
  skipped by hand. The student sees what changes before confirming.
- Holidays, and breaks of the student's university, are left out. Faculty and staff keep
  riding during a university break.
- **Semester dates and breaks** are set per university in Setup › Holidays & semesters.
  Until a university has dates, its students can book up to a month at a time.
- Before that migration is applied, students can still book one day at a time.

Students can change a day's times as often as they like until the cutoffs
(Setup › Settings › When students can pick their times, Pakistan time):

- pickup and stop: the day before, at 9:00 PM by default;
- return: 10:00 AM on the day, or 1:20 PM for returns from 2:00 PM onward.

The database enforces the same rules (`20261207000000_daily_time_rules.sql`,
`lib/schedule-cutoffs.ts` in the app). Staff can change any day at any time.
This replaces the old "plan next week on Sunday, change once per day" rule.

**Weekend reminders** (phone alerts only): Saturday at about 9 AM, everyone riding next
week gets their days and times; Sunday at about 6 PM, only students with nothing booked
are reminded. Paused students, and those on a break or past their semester, get neither.
From Sunday's pickup cutoff until the end of Monday the office sees who still has nothing booked.

## Demo logins

For showing the portal to someone; [a step-by-step walkthrough](docs/DEMO_WALKTHROUGH.md) goes with them. Three commands, run in a terminal:

- `npm run demo:check` only looks: is the database ready, and is a demo already there?
- `npm run demo:setup` adds three logins and a month of sample data. It asks for a password (8 characters or more), which all three logins share. Run it again for a fresh start.
- `npm run demo:remove` takes all of it out again.

| Role | Email | Log in at |
| --- | --- | --- |
| Student | `student@demo.test` | `/auth/login` |
| Driver | `driver@demo.test` | `/driver/login` |
| Admin | `admin@demo.test` | `/admin/login` |

The commands use the database in `.env.local`, so they change the live site if that is where it points. The demo admin is a full owner login: use a strong password and remove the demo after the call. Removing deletes only `@demo.test` accounts and rows with the script's own fixed ids. Sample riders have WhatsApp off, so nobody gets a message. Anything you add by hand while logged in as the demo admin (a holiday, a route) stays, and so does the activity log.

## Scheduled jobs

`vercel.json` runs two: `/api/cron/tick` (daily) adds the fee-day alerts, sends the messages that are waiting and removes the files of deleted accounts, and `/api/cron/storage-cleanup` (weekly) deletes uploaded files nothing points to once they are 30 days old (add `?dry=1` to only list them). Both need `CRON_SECRET`. The old planning, fee, seat and weekend jobs are gone.

## Tests

- `npm test`: unit tests (Vitest) for pricing, dates and the 8-hour rule, phone numbers, login routing, form and API validation, and WhatsApp bulk sending. One test also checks that `lib/onboarding/pricing.ts` matches the database's `onboarding_amount_due()`.
- `npm run test:e2e`: end-to-end tests (Playwright). They build the production site against a fake Supabase (`tests/e2e/fake-supabase.mjs`, sample data only) and check the landing page and fare calculator, sign-up, CNIC photos, route protection, the office's New students page, and phone layouts. Set `E2E_SKIP_BUILD=1` to reuse an existing build. First time on a new machine: `npx playwright install chromium`.
- **CI:** `.github/workflows/ci.yml` runs lint, type check, unit tests, build and end-to-end tests on every pull request and on `main`.

Error pages: `app/error.tsx` plus `app/dashboard`, `app/admin` and `app/driver` error boundaries show a friendly "Try again" screen. `app/global-error.tsx` covers the root layout. Error logging records only the error type and server reference, never personal data.

## Useful commands

- `npm run dev` — local development server
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript
- `npm test` / `npm run test:e2e` — unit / end-to-end tests
- `npm run build` — production build and type checking
- `npm start` — serve the last production build
