# Turning on Google Maps

The rider's "Where's my van" and the office's Live fleet map show Google Maps
with live traffic once a key is set. Without a key, or whenever Google can't be
reached or refuses, both show the app's own drawing instead.

## Set it up (about 15 minutes, needs a bank card)

1. Open <https://console.cloud.google.com> with the company's Google account and make a project, for example "Eagles Elite maps".
2. **Billing:** add a card. Google asks for one even for free use.
3. **APIs & Services > Library:** turn on **Maps JavaScript API**. Nothing else is needed.
4. **APIs & Services > Credentials > Create credentials > API key.** Open the key and set:
   - *Application restrictions:* **Websites**, then add `https://portal.eagleselitepk.com/*` and `https://eagle-elites-liard.vercel.app/*`.
   - *API restrictions:* **Restrict key**, then choose only **Maps JavaScript API**.
5. **So it can never cost more than you want:** APIs & Services > Maps JavaScript API > Quotas. Set *Map loads per day* to **320**. That stays inside the 10,000 free map openings a month. Past the limit, riders see our own drawing until the next day. Raise it later if you want to pay for more.
6. **Billing > Budgets & alerts:** make a small budget, so Google emails you if anything is ever charged.
7. In **Vercel > the project > Settings > Environment Variables**, add `NEXT_PUBLIC_GOOGLE_MAPS_KEY` with the key, then redeploy.

The key is visible to anyone who opens the site. That is normal for Google Maps, and it is why steps 4 and 5 matter.

## What it costs (Google's price list, checked 22 December 2026)

- The first 10,000 map openings each month are free, then 7 US dollars per 1,000.
- One opening is one rider opening the live map. The van moving, zooming and switching tabs don't count again.
- Example: 300 riders, twice a day, 22 days is 13,200 openings, about 22 dollars a month. Riders who reopen the app count again.
- The office's map opens Google only when a van is on the road.

## If the map shows the drawing instead of Google

Open the page on a computer, press F12 and look at the Console. Google names the reason:

- `RefererNotAllowedMapError`: the website in step 4 doesn't match the address.
- `ApiNotActivatedMapError`: step 3 was missed.
- `BillingNotEnabledMapError`: step 2 was missed, or the card failed.
- `OverQuotaMapError`: today's limit from step 5 is used up.
