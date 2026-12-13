import type { Point } from '@/lib/live-van';

/**
 * Where the campuses are, to label the live maps. Positions are approximate
 * (the main gate or thereabouts) and used for drawing only.
 */
export type Campus = Point & { key: string; label: string; match: RegExp };

export const CAMPUSES: Campus[] = [
  { key: 'nust', label: 'NUST H-12', lat: 33.6425, lng: 72.9903, match: /\bnust\b|sciences and technology/i },
  { key: 'fast', label: 'FAST H-11', lat: 33.6561, lng: 73.0153, match: /\bfast\b|nuces/i },
  { key: 'iiui', label: 'IIUI H-10', lat: 33.6584, lng: 73.0246, match: /\biiui\b|international islamic/i },
  { key: 'bahria', label: 'Bahria E-8', lat: 33.7155, lng: 73.0285, match: /bahria univ/i },
  { key: 'air', label: 'Air Uni E-9', lat: 33.7139, lng: 73.0246, match: /air univ/i },
  { key: 'comsats', label: 'COMSATS', lat: 33.6518, lng: 73.1569, match: /comsats/i },
];

/** The campus a rider's institution names, when it's one we can place. */
export function campusOf(institution: string | null | undefined): Campus | null {
  if (!institution) return null;
  return CAMPUSES.find((campus) => campus.match.test(institution)) ?? null;
}
