import { emailPage, escapeHtml } from './layout';

/** What the button says, by kind of message. */
const BUTTON: Record<string, string> = {
  approved: 'Open my page',
  application_back: 'See what to fix',
  photo_back: 'Send the photo again',
  unfinished: 'Finish signing up',
};

/** One message from the app's inbox as an email: subject, web page and plain text. */
export function messageEmail(message: { kind: string; title: string; body: string; url: string | null; name?: string | null }, site: string) {
  const link = `${site}${message.url?.startsWith('/') && !message.url.startsWith('//') ? message.url : '/dashboard'}`;
  const first = message.name?.trim().split(/\s+/)[0];
  const label = BUTTON[message.kind] ?? 'Open my page';
  const why = message.kind === 'unfinished' ? 'You got this once because you started signing up with Eagles Elite.' : 'You got this because you applied to ride with Eagles Elite.';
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
