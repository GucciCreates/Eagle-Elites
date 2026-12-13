# Sign-up, password reset and Google sign-in: dashboard setup

The code handles every sign-in path, but four settings live in the Supabase
and Google dashboards. If any of them is missing, emails don't arrive or links
land in the wrong place. Do these once, in order. Each takes a few minutes.

Production site: `https://eagle-elites-liard.vercel.app`

## 1. Supabase → Authentication → URL Configuration

**Site URL:** `https://eagle-elites-liard.vercel.app`

If this is `http://localhost:3000` (the default), every email link points at
a computer that isn't yours, and the link fails.

**Redirect URLs**: add all of these.

```
https://eagle-elites-liard.vercel.app/auth/callback
https://eagle-elites-liard.vercel.app/auth/confirm
https://eagle-elites-liard.vercel.app/auth/reset-password
https://eagle-elites-liard.vercel.app/admin/reset-password
https://eagle-elites-liard.vercel.app/driver/reset-password
https://*-shehroz-khans-projects-2607de67.vercel.app/**
http://localhost:3000/**
```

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

The two branded emails are ready to paste, as whole files. For each one: open
the template in Supabase, switch the body to **Source**, delete what is there,
paste the file and save.

| Template | Subject | Body: paste all of |
|---|---|---|
| **Confirm sign up** | `Confirm your Eagles Elite account` | [emails/confirm-signup.html](emails/confirm-signup.html) |
| **Reset password** | `Reset your Eagles Elite password` | [emails/reset-password.html](emails/reset-password.html) |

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
change the words too. The seal in the emails loads from the live site, so it
shows once the site has been published.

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

- **Confirm email:** on (recommended). Students confirm their address, then
  the link signs them in and opens onboarding.
- **Minimum password length:** 8, to match the sign-up form.

## How each flow works now

| Flow | What the student sees |
|---|---|
| Sign up with email | Form → "Check your email" (type the code there, or resend) → link or code signs them in → choose your ride |
| Sign up with Google | Google screen → choose your ride |
| Log in before confirming | "Please confirm your email first" with a resend button |
| Forgot password | Email → link opens "Set a new password" → log in |
| Expired or used link | Login page explains it and how to get a new one |
