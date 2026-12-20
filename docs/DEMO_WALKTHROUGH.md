# Showing the portal to the owner

About 20 minutes. All the riders, drivers and numbers are made up.

## Before the call

1. Make sure the latest version is live (pushed, and Vercel has finished).
2. In a terminal, in this project, run `npm run demo:setup`. Type `yes`, then choose a strong password and type it twice. It stays hidden. All three logins use it.
3. Open three separate windows. They can't share one, because each browser window keeps a single login:
   - **Admin:** your normal browser, `/admin/login`, `admin@demo.test`
   - **Driver:** a private window, `/driver/login`, `driver@demo.test`
   - **Student:** your phone or a second browser, `/auth/login`, `student@demo.test`
4. Make the driver and student windows narrow, like a phone. Put them side by side.
5. The sample runs, stops and vans show to anyone signed in, so do this shortly before the call.
6. Practise once, then run `npm run demo:setup` again. It puts the day back to the start. Log in again afterwards.
7. In **Drivers & vans › Fleet**, rename or remove the old test vans "hh" and "Coster 12322". They are real entries, not part of the demo.

## The story: one day with Eagles Elite

### 1. The office plans the vans (admin, 4 min)

- **Today › Needs you:** everything waiting for a decision, in one list. Each line opens the right page.
- **Setup › Runs:** the day's timetable, four morning runs and four returns. Open **Morning 2** with **Edit**: each stop has its own time, and NUST and Air University share the van. Close it without saving.
- **Today › Plan:** tomorrow's runs, each with a van already suggested. One van does several runs in a day. Press **Publish runs** and every rider has a seat.
- **Live fleet map:** Imran's van EE-12 hasn't started yet. Keep this in view.

Say: "You set the runs once. Students pick one, and the app works out the vans."

### 2. One van, several runs (driver and student side by side, 7 min)

1. Student: **Book › Book a ride**. Each weekday has its own pickup and return. Open one: there are two runs, Morning 1 and Morning 2, each with the time at this student's own stop, and two returns. Tap **Next**, choose **Month**, then **Next** again: it shows the days, the holidays left out and what changes. Tap **Confirm booking**.
2. Driver: the map is open with the shift for this time of day. Tap the shift name at the top: the sheet slides up with Imran's four runs, 7:10, 9:20, 1:30 and 4:30. Tap the 9:20 run: G-11 says **Auto-skipped**, because its only rider isn't coming today.
3. Driver: tap the 7:10 run, pull the sheet down, then tap **Go Live**. If it asks whether to start now, say yes. Allow location if asked.
4. Student: within about 30 seconds it says **Van is on the way**, with the distance and a small map.
5. Driver: at the first stop Ayesha already says **Present**. Nothing to tap but **Next Stop**.
6. Driver: tap **Ping Stop (Arrived)** for Hamza. Wait about 20 seconds. The student's card turns gold: **Your van is at the stop**, with the 3-minute timer.
7. Driver: tap Hamza once to show **Absent**, and again for **Present**. Nothing is saved until the van leaves. Tap **Next Stop**. The student now sees **You are on board**.
8. Go on with **Next** to the campus, then **End Shift**. The student is asked to rate the ride. Only the office sees ratings.
9. Driver: open the menu (☰): the van check is one switch, and fuel, problems, tomorrow and leave are all there. Try **Sun** for the daylight screen.

Say: "Nobody has to phone the driver to ask where the van is, and the driver never stops for nobody."

### 3. Fees (student, then admin, 3 min)

1. Student: the red banner says this month's fee is due. Tap **Fees › Submit fee**, choose **Online** (transaction ID and any picture) or **Cash** (who took it), and send. It then shows **Waiting for approval**.
2. Admin: **Money › Receipts**. The app has already checked the amount, the month and whether that ID was used before. Press **Accept & mark paid**.
3. Student: refresh. **Fees paid.**
4. Admin: **Money › Profit**, then **Accounting** at the bottom of that page: the whole month with salaries and rent.

### 4. Running the business (admin, 3 min)

- **Riders › Applications:** two people waiting. Approve one and give them a route.
- **Riders › Scores:** every student starts the month at 100. One is under 50, so the app asks the office to call them. There's also an appeal to decide. In the first week or so of a month the scores are still high.
- **Today › Attendance:** one student booked and didn't come three days in a row. Call them, clear the flag, or stop their rides. The same student is marked in the Students list.
- **Riders › Safety:** SOS and breakdown reports, and each driver's document checks.
- **Drivers & vans › Performance:** scores from riders.

## Good to know on the call

- **Don't tap Call or WhatsApp.** The sample phone numbers are invented, but they could belong to someone.
- **The map shows where you are.** The driver's window shares your real location while the trip is running. Say no to location if you'd rather not; the rest still works.
- **WhatsApp messages aren't connected yet.** If asked: the messages are built, and the WhatsApp Business account still has to be linked.
- Before its time, a stop shows **You are early** and waits until then plus 3 minutes. For the timer to count down from 3, start after 7:30 AM.
- If the student's page seems behind, give it 20 to 30 seconds, or refresh.
- Things you add by hand (a holiday, a route, semester dates) are real and stay on the site. Delete them afterwards.
- **Semester** says the office hasn't set the dates until you add them in **Setup › Holidays & semesters**. Add only the university's real dates: its real students see them too.

## Questions to ask the owner

- **When does each university's semester end, and when are its breaks?** These go in **Setup › Holidays & semesters**, so students can book the whole semester at once.
- **Who may take cash fees?** Students write the name themselves. If only a few people may, we can make it a list to pick from.
- How much is the clean-month discount? It's blank for now.
- The real stops and pickup times for each campus.
- **The daily runs:** how many morning and return runs, which campuses share one, and the time at each stop. These go in **Setup › Runs**. The sample times are invented, so don't keep them.
- Who should have an office login, and who is Owner, Operations or Accounts?

## After the call

Run `npm run demo:remove`. The demo admin can do everything an owner can, so don't leave it on the live site.

This also takes away the sample runs, stops, vans, drivers and times. Enter the real ones after it, not before.
