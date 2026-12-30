import { BRAND, CONTACTS } from '../brand';

/**
 * One look for every email: the seal on a morning sky over the hills, one clear
 * button, plain words. Built from tables and inline styles because mail apps
 * drop everything else, and readable with pictures switched off.
 */

const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = '#101418';
const MUTE = '#56606b';
const LINE = '#e4e2dc';

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type EmailPage = {
  /** Where the pictures load from. */
  site: string;
  /** Shown in the tab and in some mail apps. */
  title: string;
  /** The grey line beside the subject in an inbox. */
  preheader: string;
  heading: string;
  /** Paragraphs, already safe HTML. */
  body: string[];
  /** The account this is about, set apart so it can be checked at a glance. */
  account?: string;
  button?: { label: string; href: string };
  /** Small line under the button. */
  buttonNote?: string;
  /** A code to type, with the line above it. */
  code?: { label: string; value: string };
  steps?: string[];
  /** Quiet last line, usually "wasn't you?". */
  closing?: string;
  /** The same warning given its own panel, for emails where it matters most. */
  safety?: { heading: string; lines: string[] };
  /** Why this person got the email. */
  why: string;
};

const p = (html: string, style: string) => `<p style="margin:0;${FONT};${style}">${html}</p>`;

export function emailPage(page: EmailPage): string {
  const rows: string[] = [];
  rows.push(`<h1 style="margin:0 0 12px;${FONT};font-size:26px;line-height:33px;font-weight:bold;color:${INK};">${page.heading}</h1>`);
  for (const text of page.body) rows.push(p(text, `padding:0 0 14px;font-size:16px;line-height:25px;color:#2f3942;`));
  if (page.account) {
    rows.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px;"><tr><td bgcolor="#eaf6fd" style="background-color:#eaf6fd;border-radius:12px;padding:14px 18px 15px;">
<p style="margin:0 0 2px;${FONT};font-size:13px;line-height:19px;color:#1a5675;">Your account</p>
<p style="margin:0;${FONT};font-size:17px;line-height:24px;font-weight:bold;color:${INK};word-break:break-word;">${page.account}</p>
</td></tr></table>`,
    );
  }
  if (page.button) {
    rows.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;"><tr><td align="center" bgcolor="#f4b400" style="background-color:#f4b400;border-radius:12px;">
<a href="${page.button.href}" target="_blank" style="display:block;padding:17px 18px;${FONT};font-size:17px;line-height:22px;font-weight:bold;color:${INK};text-decoration:none;">${page.button.label}</a>
</td></tr></table>`,
    );
  }
  if (page.buttonNote) rows.push(`<p align="center" style="margin:12px 0 0;${FONT};font-size:13px;line-height:20px;color:${MUTE};">${page.buttonNote}</p>`);
  if (page.code) {
    rows.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;"><tr><td align="center" bgcolor="#eaf6fd" style="background-color:#eaf6fd;border:1px solid #c5e6f7;border-radius:12px;padding:16px 12px 18px;">
<p style="margin:0 0 6px;${FONT};font-size:13px;line-height:19px;color:#1a5675;">${page.code.label}</p>
<p style="margin:0;font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:30px;line-height:38px;font-weight:bold;letter-spacing:6px;color:${INK};">${page.code.value}</p>
</td></tr></table>`,
    );
  }
  if (page.steps) {
    rows.push(p('What’s next', `padding:26px 0 6px;font-size:15px;line-height:22px;font-weight:bold;color:${INK};`));
    rows.push(
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0">${page.steps
        .map(
          (step, i) =>
            `<tr><td width="34" valign="top" style="padding:5px 0;"><span style="display:inline-block;width:24px;height:24px;border-radius:12px;background-color:#fff6db;color:#7a5600;${FONT};font-size:12px;line-height:24px;font-weight:bold;text-align:center;">${i + 1}</span></td><td valign="top" style="padding:5px 0;${FONT};font-size:15px;line-height:24px;color:${INK};">${step}</td></tr>`,
        )
        .join('')}</table>`,
    );
  }
  if (page.closing) rows.push(p(page.closing, `padding:24px 0 0;font-size:14px;line-height:22px;color:${MUTE};`));

  if (page.safety) {
    rows.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;"><tr><td style="border-top:1px solid ${LINE};padding:22px 0 0;">
<p style="margin:0 0 4px;${FONT};font-size:15px;line-height:23px;font-weight:bold;color:${INK};">${page.safety.heading}</p>
${page.safety.lines.map((line) => p(line, `padding:0 0 8px;font-size:15px;line-height:23px;color:${MUTE};`)).join('\n')}
</td></tr></table>`,
    );
  }

  const [contact] = CONTACTS;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<meta name="format-detection" content="telephone=no,date=no,address=no">
<title>${page.title} | ${BRAND.name}</title>
</head>
<body style="margin:0;padding:0;background-color:#fbfaf6;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#fbfaf6;">${page.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fbfaf6" style="background-color:#fbfaf6;">
<tr><td align="center" style="padding:20px 10px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">

<!-- Sky and hills -->
<tr><td align="center" bgcolor="#eaf6fd" style="background-color:#eaf6fd;border-radius:18px 18px 0 0;font-size:0;line-height:0;">
<img src="${page.site}/brand/email-header.png" width="600" alt="${BRAND.name}" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:18px 18px 0 0;${FONT};font-size:22px;line-height:90px;font-weight:bold;color:${INK};">
</td></tr>

<!-- Message -->
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;border-left:1px solid ${LINE};border-right:1px solid ${LINE};padding:30px 24px 30px;">
${rows.join('\n')}
</td></tr>

<!-- Company details -->
<tr><td align="center" bgcolor="#f4f2ec" style="background-color:#f4f2ec;border:1px solid ${LINE};border-radius:0 0 18px 18px;padding:18px 22px 20px;${FONT};font-size:12px;line-height:19px;color:${MUTE};">
${page.why}<br><br>
${escapeHtml(BRAND.legalName)}<br>
${escapeHtml(BRAND.address)}<br>
WhatsApp <a href="https://wa.me/${contact.e164}" style="color:${INK};font-weight:bold;text-decoration:none;">${contact.display}</a>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>
`;
}
