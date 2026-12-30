# Sign-up, password reset and Google sign-in: dashboard setup

The code handles every sign-in path, but four settings live in the Supabase
and Google dashboards. If any of them is missing, emails don't arrive or links
land in the wrong place. Do these once, in order. Each takes a few minutes.

Production site: `https://portal.eagleselitepk.com`

## 1. Supabase → Authentication → URL Configuration

**Site URL:** `https://portal.eagleselitepk.com`

If this is `http://localhost:3000` (the default), every email link points at
a computer that isn't yours, and the link fails.

**Redirect URLs**: add all of these.

```
https://portal.eagleselitepk.com/auth/callback
https://portal.eagleselitepk.com/auth/confirm
https://portal.eagleselitepk.com/auth/reset-password
https://portal.eagleselitepk.com/admin/reset-password
https://portal.eagleselitepk.com/driver/reset-password
https://*-shehroz-khans-projects-2607de67.vercel.app/**
https://eagle-elites-liard.vercel.app/auth/callback   (and the same five for the old address)
http://localhost:3000/**
com.eagleselitepk.app://login
com.eagleselitepk.app.test://login
```

The last two bring people back into the phone app and its test version after Google.

The wildcard line lets Vercel preview links sign in too. An address missing
from this list makes Supabase fall back to the Site URL. The app now catches
that case and finishes the sign-in, but the list should still be complete.

## 2. Supabase → Authentication → Emails → SMTP Settings (custom email sender)

Supabase's built-in email sender is for testing only. It delivers **only to
members of your Supabase team**, and only a few emails an hour. Students never
receive their confirmation or reset emails. This is the most likely reason
"reset password doesn't work".

### Now: send through the business Gmail (free, no domain needed)

Gmail lets other apps send mail through it with an **app password**: a
separate 16-letter password that only works for sending. Gmail allows about
500 emails a day, which is plenty for sign-ups and resets.

1. Sign in to the business Gmail account at myaccount.google.com.
2. **Security → 2-Step Verification**: turn it on (app passwords need it).
3. Open myaccount.google.com/apppasswords, name it `Supabase`, and copy the
   16-letter password it shows. Paste it only into Supabase in the next
   step. Don't send it in chat, email or WhatsApp.
4. In Supabase, **Authentication → Emails → SMTP Settings**, turn on
   **Enable custom SMTP** and fill in:

   | Field | Value |
   |---|---|
   | Sender email | the business Gmail address |
   | Sender name | Eagles Elite |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | Username | the business Gmail address |
   | Password | the 16-letter app password |

5. Save, then sign up on the site with a personal email to check that the
   confirmation email arrives (check spam the first time).

### Later: once you have a domain

Move to a sending service on your own domain (for example Resend, with
3,000 emails a month free) so emails come from `no-reply@yourdomain` and land
in spam less often. Only the SMTP fields above change; nothing in the code does.

After SMTP is on, raise **Authentication → Rate Limits → emails sent per
hour** to around 100.

## 3. Supabase → Authentication → Emails → Templates

Supabase only lets you edit these once section 2 is done. The branded emails
are ready to paste, as whole files. For each one: open the template in
Supabase, switch the body to **Source**, delete what is there, paste the file
and save. For the two under **Security**, also switch the email on.

The files are made from `lib/email/auth-emails.ts`. Change the words there, run
`npx vitest run tests/unit/emails.test.ts -u`, then paste again.

| Template | Subject | Body: paste all of |
|---|---|---|
| **Confirm sign up** | `Confirm your Eagles Elite account` | [emails/confirm-signup.html](emails/confirm-signup.html) |
| **Reset password** | `Reset your Eagles Elite password` | [emails/reset-password.html](emails/reset-password.html) |
| **Invite user** (new drivers) | `Your Eagles Elite driver account` | [emails/invite-driver.html](emails/invite-driver.html) |
| **Magic link or OTP** | `Your Eagles Elite sign-in link` | [emails/magic-link.html](emails/magic-link.html) |
| **Change email address** | `Confirm your new email for Eagles Elite` | [emails/change-email.html](emails/change-email.html) |
| **Reauthentication** | `Your Eagles Elite code` | [emails/reauthentication.html](emails/reauthentication.html) |
| Security › **Password changed** | `Your Eagles Elite password was changed` | [emails/password-changed.html](emails/password-changed.html) |
| Security › **Email address changed** | `Your Eagles Elite email was changed` | [emails/email-changed.html](emails/email-changed.html) |

Leave everything inside `{{ … }}` as it is. Supabase fills those in:

| In the file | What it does |
|---|---|
| `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email` | The confirm button. It works on **any** phone or computer. |
| `{{ .Token }}` | The same confirmation as a code, for when the button won't open. Students type it on the "Check your email" page. |
| `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery` | The reset button. It sends students, admins and drivers to their own reset page. |

Don't swap these for Supabase's default `{{ .ConfirmationURL }}`: that link
only works in the browser that asked for it, so a student who signs up on a
laptop and opens the email on their phone gets "link expired".

The emails say "Valid for 60 minutes". That is Supabase's default (**Providers
→ Email → Email OTP expiration**, 3600 seconds); if you change it there,
change the words too. The picture in the emails loads from the live site
(`public/brand/email-header.png`), so it shows once the site is published.

After pasting, sign up with a personal address and ask for one password reset,
and open both on a phone.

## 4. Google sign-in

Follow [GOOGLE_OAUTH_SETUP.md](GOOGLE_OAUTH_SETUP.md), then check these two
things, which are the usual reasons Google sign-in "isn't set up right":

- **Google Cloud → APIs & Services → OAuth consent screen → Publishing
  status** must be **In production**. While it says **Testing**, only the
  email addresses on its test-user list can sign in; everyone else sees
  "Access blocked".
- The consent screen's **App name**, **support email** and **logo** are what
  students see on Google's screen. Set them to Eagles Elite.

If Google is switched off in Supabase, the app now says so plainly ("Google
sign-in isn't switched on yet") instead of failing silently.

## 5. Supabase → Authentication → Providers → Email

- **Confirm email:** on, but only **after** section 2 works. Turned on without a
  working sender, new students can't get in at all. Students confirm their address, then
  the link signs them in and opens onboarding.
- **Minimum password length:** 8, to match the sign-up form.

## 6. Student messages by email

The app can also email students their messages: approvals, returned photos and
fees always, and everything else when no phone alert reached them. It uses the
same business Gmail, with a second app password so either can be cancelled on
its own.

1. Run `supabase/migrations/20261230000000_email.sql` in Supabase.
2. Make another app password (section 2, step 3) and name it `Vercel`.
3. In Vercel → the project → **Settings → Environment Variables**, add these for
   **Production**, then redeploy:

   | Name | Value |
   |---|---|
   | `EMAIL_USER` | the business Gmail address |
   | `EMAIL_PASSWORD` | the 16-letter app password (mark it Sensitive) |

4. In the admin dashboard, **Setup → Announcements → Reminders → Send me a test**.

The app stops at 350 emails in 24 hours, so password resets always have room
(Gmail allows about 500). Change it with `EMAIL_DAILY_LIMIT`. To switch student
emails off, delete `EMAIL_PASSWORD` in Vercel and redeploy.

## How each flow works now

| Flow | What the student sees |
|---|---|
| Sign up with email | Form → "Check your email" (type the code there, or resend) → link or code signs them in → choose your ride |
| Sign up with Google | Google screen → choose your ride |
| Log in before confirming | "Please confirm your email first" with a resend button |
| Forgot password | Email → link opens "Set a new password" on any device → log in |
| New driver | Office adds the driver → invitation email → "Set a new driver password" → log in |
| Expired or used link | Login page explains it and how to get a new one |
