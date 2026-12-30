// Single source of truth for brand, contact and legal details.
// Update here and every page (landing, auth, footer, structured data) follows.

export const BRAND = {
  name: 'Eagles Elite',
  legalName: 'Eagles Elite Transport Service (SMC-Private) Limited',
  tagline: 'Student & staff transport',
  registration: 'SECP Registered · Company No. 0230722',
  email: 'eagleselitepk@gmail.com',
  address: 'EETS Office, Opp J., Barrier 03, Wah Cantt 47040, Pakistan',
  cities: ['Islamabad', 'Rawalpindi', 'Wah Cantt'],
  /** The official seal: a white circle on a transparent square, 512 px. */
  logoSrc: '/brand/logo.png',
  /** The same seal at 192 px, for headers and other small places. */
  emblemSrc: '/brand/emblem.png',
} as const;

export const CONTACTS = [
  { name: 'M. Hammad', display: '0322 5166580', e164: '923225166580' },
  { name: 'Engr. Waleed', display: '0313 5018125', e164: '923135018125' },
] as const;

const PRIMARY_WHATSAPP = CONTACTS[0].e164;

/** `phone` as digits with the country code (normalizePkPhone). */
export const whatsappLinkTo = (phone: string, message: string) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

/** To the office. */
export const whatsappLink = (message: string) => whatsappLinkTo(PRIMARY_WHATSAPP, message);

export const WHATSAPP_GENERAL = whatsappLink(
  "Hi Eagles Elite, I'd like to ask about student transport.",
);

/** Public site URL for metadata, sitemap and social cards. */
export function siteUrl() {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'http://127.0.0.1:3000');
  return raw.replace(/\/+$/, '');
}
