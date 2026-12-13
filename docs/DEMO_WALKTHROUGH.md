# Showing the portal to the owner

About 15 minutes. All the riders, drivers and numbers are made up.

## Before the call

1. Make sure the latest version is live (pushed, and Vercel has finished).
2. In a terminal, in this project, run `npm run demo:setup`. Type `yes`, then choose a strong password and type it twice. It stays hidden. All three logins use it.
3. Open three separate windows. They can't share one, because each browser window keeps a single login:
   - **Admin:** your normal browser, `/admin/login`, `admin@demo.test`
   - **Driver:** a private window, `/driver/login`, `driver@demo.test`
   - **Student:** your phone or a second browser, `/auth/login`, `student@demo.test`
4. Make the driver and student windows narrow, like a phone. Put them side by side.
5. Practise once, then run `npm run demo:setup` again. It puts the day back to the start. Log in again afterwards.
6. In **Drivers & vans › Fleet**, rename or remove the old test vans "hh" and "Coster 12322". They are real entries, not part of the demo.

## The story: one day with Eagle Elites

### 1. The office in the morning (admin, 3 min)

- **Today › Needs you:** everything waiting for a decision, in one list. Each line opens the right page.
- **Live fleet map:** three vans. Imran's van EE-12 hasn't started yet. Keep this in view.
- **Today › Plan:** press **Preview**. The app fills the vans from the riders' own weekly times.

### 2. The trip, live (driver and student side by side, 5 min)

1. Driver: on **Today’s Shifts**, tap **VAN IS OK**, then the gold **START … SHIFT** button on the morning pickup, whatever the time is. Allow location if asked.
2. Student: within about 30 seconds it says **Van is on the way**, with the distance and a small map.
3. Driver: tap **Arrived at stop**, then **Board** for Ayesha, the first stop.
4. Driver: tap **Arrived at stop** for Hamza. Wait about 20 seconds. The student's card turns gold: **Your van is at the stop**, with the 3-minute timer.
5. Driver: tap **Board**. The student now sees **You are on board**.
6. Pick up the last two, then **WE ARRIVED**. The student is asked to rate the ride. Only the office sees ratings.

Say: "Nobody has to phone the driver to ask where the van is."

### 3. Fees (student, then admin, 3 min)

1. Student: the red banner says this month's fee is late. Tap **Pay › Upload payment receipt**, choose any picture, type a transaction ID, and send.
2. Admin: **Money › Receipts**. The app has already checked the amount, the month and whether that ID was used before. Press **Accept & mark paid**.
3. Student: refresh. **Fees paid.**
4. Admin: **Money › Profit**, then **Accounting** at the bottom of that page: the whole month with salaries and rent.

### 4. Running the business (admin, 3 min)

- **Riders › Applications:** two people waiting. Approve one and give them a route.
- **Riders › Punctuality:** strikes for missed rides, and an appeal to decide.
- **Riders › Safety:** SOS and breakdown reports, and each driver's document checks.
- **Drivers & vans › Performance:** scores from riders.

## Good to know on the call

- **Don't tap Call or WhatsApp.** The sample phone numbers are invented, but they could belong to someone.
- **The map shows where you are.** The driver's window shares your real location while the trip is running. Say no to location if you'd rather not; the rest still works.
- **WhatsApp messages aren't connected yet.** If asked: the messages are built, and the WhatsApp Business account still has to be linked.
- If the student's page seems behind, give it 20 to 30 seconds, or refresh.
- Things you add by hand (a holiday, a route) are real and stay on the site. Delete them afterwards.

## Questions to ask the owner

- **When is the fee due?** The website says by the 10th. The dashboards count it late after the 2nd. Pick one; the office date is in **Setup › Operations**.
- How much is the clean-month discount? It's blank for now.
- The real stops and pickup times for each campus.
- **The daily runs:** how many morning and return runs, which campuses share one, and the time at each stop. These go in **Setup › Runs** once the database update is in.
- Who should have an office login, and who is Owner, Operations or Accounts?

## After the call

Run `npm run demo:remove`. The demo admin can do everything an owner can, so don't leave it on the live site.
