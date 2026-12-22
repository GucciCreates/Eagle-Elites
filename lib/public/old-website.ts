/**
 * eagleselitepk.com was a WordPress site until December 2026. Its pages are still
 * in Google and in old WhatsApp chats, so each old address leads to the closest
 * page here. Temporary (307) on purpose: browsers don't remember it, so the old
 * site can be put back.
 */
const CAMPUS: [string, string][] = [
  ['air-university', 'air-university'],
  ['air-university-au-route', 'air-university'],
  ['air-university-south-campus', 'air-university'],
  ['bahria-university', 'bahria-university'],
  ['bahria-university-route', 'bahria-university'],
  ['nust-university', 'nust'],
  ['nust-h-12-sector-route', 'nust'],
  ['fast-nuces', 'fast-nuces'],
  ['fast-university-h-11-route', 'fast-nuces'],
  ['national-defence-university', 'national-defence-university'],
  ['national-defence-university-ndu-route', 'national-defence-university'],
];

const PAGES: [string, string][] = [
  ['/book-a-seat', '/auth/signup'],
  ['/pricing', '/#fares'],
  ['/routes', '/#fares'],
  ['/routes/:rest*', '/#fares'],
  ['/pick-drop', '/#fares'],
  ['/pick-drop-:sector', '/#fares'],
  ['/faqs', '/#faq'],
  ['/faq-category/:rest*', '/#faq'],
  ['/eets_faq/:rest*', '/#faq'],
  ['/rent-a-car', '/#fleet'],
  // Trips, weddings and offices have no page here: the office answers these itself.
  ...['/contact', '/travel-tourism', '/tours/:rest*', '/wedding-transport', '/corporate-transport', '/intercity-travel'].map(
    (path): [string, string] => [path, '/#contact'],
  ),
  ...[
    '/about',
    '/services',
    '/blog',
    '/description',
    '/sample-page',
    '/category/:rest*',
    '/author/:rest*',
    '/eets_partner/:rest*',
    '/eets_reviews/:rest*',
    '/eets_team/:rest*',
    '/kashmir-neelum-valley-the-lush-paradise-of-northern-pakistan',
    '/why-live-gps-tracking-is-a-game-changer-for-university-transport',
    '/the-ultimate-guide-to-skardu-valley-gateway-to-great-peaks',
    '/a-students-guide-to-stress-free-daily-commutes-in-islamabad',
    '/top-5-must-visit-places-in-hunza-valley-2026-summer-guide',
  ].map((path): [string, string] => [path, '/']),
];

export const OLD_WEBSITE_REDIRECTS = [
  ...CAMPUS.map(([from, to]): [string, string] => [`/routes/${from}`, `/campus/${to}`]),
  ...PAGES,
].map(([source, destination]) => ({ source, destination, permanent: false }));
