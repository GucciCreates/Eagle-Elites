import { emailPage, escapeHtml } from './layout';

/** What the button says, by kind of message. */
const BUTTON: Record<string, string> = {
  approved: 'Book my rides',
  application_back: 'See what to fix',
  photo_back: 'Send the photo again',
  missing_docs: 'Add my photos',
  fee_due: 'Pay and add my receipt',
  fee_overdue: 'Pay and add my receipt',
  not_booked: 'Book my rides',
  next_week: 'See my rides',
  seat_confirm: 'Confirm my seat',
};

/** One message from the app's inbox as an email: subject, web page and plain text. */
export function messageEmail(message: { kind: string; title: string; body: string; url: string | null; name?: string | null }, site: string) {
  const link = `${site}${message.url?.startsWith('/') && !message.url.startsWith('//') ? message.url : '/dashboard'}`;
  const first = message.name?.trim().split(/\s+/)[0];
  const label = BUTTON[message.kind] ?? 'Open the app';
  const why = 'You got this because you ride with Eagles Elite. Turn on phone alerts in the app to get reminders there too.';
  const lines = message.body.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  return {
    subject: message.title.replace(/[\r\n]+/g, ' '),
    html: emailPage({
      site,
      title: escapeHtml(message.title),
      preheader: escapeHtml(message.body.slice(0, 140)),
      heading: escapeHtml(message.title),
      body: [...(first ? [`Hi ${escapeHtml(first)},`] : []), ...lines.map(escapeHtml)],
      button: { label, href: escapeHtml(link) },
      why,
    }),
    text: [first ? `Hi ${first},` : '', ...lines, `${label}: ${link}`, why].filter(Boolean).join('\n\n'),
  };
}
