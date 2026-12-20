import { relationPossessive } from '@/lib/cnic';

export const DOCUMENT_BUCKET = 'student-documents';
export const PHOTO_BUCKET = 'student-photos';

export type DocumentKind = 'photo' | 'cnic_front' | 'cnic_back' | 'guardian_front' | 'guardian_back' | 'uni_card';
export type StudentDocument = {
  id: string;
  kind: DocumentKind;
  path: string;
  status: 'pending' | 'accepted' | 'rejected';
  reason: string | null;
};

export const REQUIRED_KINDS: DocumentKind[] = ['photo', 'cnic_front', 'cnic_back', 'guardian_front', 'guardian_back'];

/** Private storage bucket for each kind (passport photos live apart from CNICs). */
export const bucketForKind = (kind: DocumentKind) => (kind === 'photo' ? PHOTO_BUCKET : DOCUMENT_BUCKET);

/** "Your CNIC, front" for the student; "Father’s CNIC, front" either way. */
export function documentLabel(kind: DocumentKind, relation: string | null | undefined, own = 'Your') {
  if (kind === 'photo') return 'Passport photo';
  if (kind === 'uni_card') return own === 'Your' ? 'Uni ID or admit card' : 'Uni card';
  const side = kind.endsWith('front') ? 'front' : 'back';
  return `${kind.startsWith('cnic') ? own : relationPossessive(relation)} CNIC, ${side}`;
}

/** The required photos that are in (a photo the office sent back doesn't count). */
export const photosIn = (docs: Pick<StudentDocument, 'kind' | 'status'>[]) => REQUIRED_KINDS.filter((kind) => docs.some((doc) => doc.kind === kind && doc.status !== 'rejected')).length;

/** One-tap reasons when the office asks for a photo again. */
export const PHOTO_REASONS = [
  'The photo is blurry. Please take it again.',
  'Face is not clear or too dark.',
  'Use a front-facing passport-style photo.',
  'Part of the card is cut off.',
  'This is the wrong side of the card.',
  'This is not the right person’s card.',
  'The card has expired.',
];
