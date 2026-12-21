/** URL-safe slug for an institution or campus name ("FAST-NUCES" → "fast-nuces"). */
export function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Official logos, by slug. Drop a file into public/institutions/ and list it
 * here; institutions without one show a clean monogram badge instead.
 */
export const INSTITUTION_LOGOS: Record<string, string> = {
  nust: '/institutions/nust.png',
  'national-university-of-sciences-and-technology': '/institutions/nust.png',
  'air-university': '/institutions/air-university.png',
  'bahria-university': '/institutions/bahria-university.png',
  'fast-nuces': '/institutions/fast-nuces.png',
  'national-defence-university': '/institutions/national-defence-university.png',
  ndu: '/institutions/national-defence-university.png',
};

export function institutionLogo(name: string): string | null {
  const exact = INSTITUTION_LOGOS[slugify(name)];
  if (exact) return exact;
  const key = name.trim().toLowerCase();
  if (key.includes('nust') || key.includes('sciences and technology')) return '/institutions/nust.png';
  if (key.includes('bahria')) return '/institutions/bahria-university.png';
  if (key.includes('air university')) return '/institutions/air-university.png';
  if (key.includes('fast') || key.includes('computer and emerging')) return '/institutions/fast-nuces.png';
  if (key.includes('defence university') || /\bndu\b/.test(key)) return '/institutions/national-defence-university.png';
  return null;
}

/** Short label for wordmarks ("National Defence University" → "NDU"). */
export function institutionShortName(name: string) {
  const known: Record<string, string> = {
    'national defence university': 'NDU',
    'national university of sciences and technology': 'NUST',
    'air university': 'Air University',
    'bahria university': 'Bahria University',
  };
  return known[name.trim().toLowerCase()] ?? name.trim();
}
