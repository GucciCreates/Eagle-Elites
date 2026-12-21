import { emailPage, type EmailPage } from './layout';

/**
 * The emails Supabase sends for sign-in. They are pasted into the Supabase
 * dashboard (docs/AUTH_SETUP.md, section 3), so {{ … }} is filled in there.
 * docs/emails/*.html is made from this file: change it here, then run
 *   npx vitest run tests/unit/emails.test.ts -u
 *
 * Links carry the token themselves instead of {{ .ConfirmationURL }}, which only
 * works in the browser that asked for it.
 */
const SITE = 'https://eagle-elites-liard.vercel.app';
const ACCOUNT = 'You got this because of your Eagles Elite account.';
const ONCE = 'Works once. Valid for 60 minutes.';
const HELP = 'Not you? Reset your password at once and message us on WhatsApp.';

type AuthEmail = { file: string; template: string; subject: string; page: Omit<EmailPage, 'site'> };

export const AUTH_EMAILS: AuthEmail[] = [
  {
    file: 'confirm-signup',
    template: 'Confirm sign up',
    subject: 'Confirm your Eagles Elite account',
    page: {
      title: 'Confirm your email',
      preheader: 'One tap and you can choose your ride to campus.',
      heading: 'Welcome aboard',
      body: ['Confirm your email and you’ll go straight to choosing your ride to campus.'],
      button: { label: 'Confirm my email', href: '{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email' },
      buttonNote: ONCE,
      code: { label: 'Button not working? Type this code on the sign-up page:', value: '{{ .Token }}' },
      steps: ['Choose your university and home route', 'Add your details and photos', 'We check them and approve your seat'],
      closing: 'Didn’t sign up? You can ignore this email.',
      why: 'You got this because someone signed up with this email address.',
    },
  },
  {
    file: 'reset-password',
    template: 'Reset password',
    subject: 'Reset your Eagles Elite password',
    page: {
      title: 'Reset your password',
      preheader: 'Choose a new password. The link works for 60 minutes.',
      heading: 'Set a new password',
      body: ['Someone asked to reset the password for {{ .Email }}. If it was you, choose a new one here.'],
      button: { label: 'Set a new password', href: '{{ .RedirectTo }}?token_hash={{ .TokenHash }}&amp;type=recovery' },
      buttonNote: ONCE,
      closing: 'Didn’t ask for this? You can ignore this email. Your password stays the same.',
      why: ACCOUNT,
    },
  },
  {
    file: 'invite-driver',
    template: 'Invite user',
    subject: 'Your Eagles Elite driver account',
    page: {
      title: 'Your driver account',
      preheader: 'Choose a password to open the driver app.',
      heading: 'Your driver account is ready',
      body: ['The Eagles Elite office made a driver account for {{ .Email }}. Choose a password, then sign in to see your shifts, stops and riders.'],
      button: { label: 'Choose my password', href: '{{ .SiteURL }}/driver/reset-password?token_hash={{ .TokenHash }}&amp;type=invite' },
      buttonNote: 'Works once. If the link has expired, open the driver sign-in page and tap “Forgot password?”.',
      closing: 'Not a driver with us? You can ignore this email.',
      why: 'You got this because the office added you as a driver.',
    },
  },
  {
    file: 'magic-link',
    template: 'Magic link or OTP',
    subject: 'Your Eagles Elite sign-in link',
    page: {
      title: 'Sign in',
      preheader: 'Tap once to sign in.',
      heading: 'Sign in to Eagles Elite',
      body: ['Tap the button to sign in as {{ .Email }}.'],
      button: { label: 'Sign in', href: '{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=magiclink' },
      buttonNote: ONCE,
      closing: 'Didn’t ask for this? You can ignore this email.',
      why: ACCOUNT,
    },
  },
  {
    file: 'change-email',
    template: 'Change email address',
    subject: 'Confirm your new email for Eagles Elite',
    page: {
      title: 'Confirm your new email',
      preheader: 'Confirm the change of email on your account.',
      heading: 'Confirm your new email',
      body: ['Someone asked to change the email on this account from {{ .Email }} to {{ .NewEmail }}. For safety, both addresses get this email and both need to confirm.'],
      button: { label: 'Confirm the change', href: '{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=email_change' },
      buttonNote: ONCE,
      closing: 'Didn’t ask for this? Don’t press the button, and message us on WhatsApp.',
      why: ACCOUNT,
    },
  },
  {
    file: 'reauthentication',
    template: 'Reauthentication',
    subject: 'Your Eagles Elite code',
    page: {
      title: 'Your code',
      preheader: 'Type this code to continue.',
      heading: 'Check that it’s you',
      body: ['Type this code in the app to continue.'],
      code: { label: 'Your code', value: '{{ .Token }}' },
      closing: 'Never share this code. Our staff will not ask you for it.',
      why: ACCOUNT,
    },
  },
  {
    file: 'password-changed',
    template: 'Password changed',
    subject: 'Your Eagles Elite password was changed',
    page: {
      title: 'Password changed',
      preheader: 'If this was you, there is nothing to do.',
      heading: 'Your password was changed',
      body: ['The password for {{ .Email }} was just changed. If this was you, there is nothing to do.'],
      button: { label: 'Not me: reset my password', href: '{{ .SiteURL }}/auth/reset-password' },
      closing: HELP,
      why: ACCOUNT,
    },
  },
  {
    file: 'email-changed',
    template: 'Email address changed',
    subject: 'Your Eagles Elite email was changed',
    page: {
      title: 'Email changed',
      preheader: 'If this was you, there is nothing to do.',
      heading: 'Your email was changed',
      body: ['The email on your account was changed from {{ .OldEmail }} to {{ .Email }}. If this was you, there is nothing to do.'],
      closing: 'Not you? Message us on WhatsApp at once.',
      why: ACCOUNT,
    },
  },
];

export const authEmailHtml = (email: AuthEmail) => emailPage({ site: SITE, ...email.page });
