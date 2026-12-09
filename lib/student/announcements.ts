/**
 * Announcement read state. The student app remembers the time of the newest
 * announcement the student has opened (in the browser and, once migration
 * 20261209000000 is applied, in `notification_reads`); anything later is new.
 */

/** True when timestamp `a` is later than `b`. An empty or unreadable `b` means "never seen". */
export function isAfter(a: string, b: string) {
  const later = Date.parse(a);
  const earlier = Date.parse(b);
  if (Number.isNaN(later)) return false;
  return Number.isNaN(earlier) || later > earlier;
}

/** The later of two "seen up to" timestamps, so a stale device never un-reads anything. */
export function latestSeen(a: string | null | undefined, b: string | null | undefined) {
  const first = a ?? '';
  const second = b ?? '';
  return isAfter(second, first) ? second : first;
}

/** How many announcements arrived after `seenAt`. */
export function countUnread(notes: { created_at: string }[], seenAt: string) {
  return notes.filter((note) => isAfter(note.created_at, seenAt)).length;
}
