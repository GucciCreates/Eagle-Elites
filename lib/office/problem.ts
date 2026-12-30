import { looksOffline, NO_CONNECTION } from '@/lib/offline';

/** What the office reads when a change was refused. */
export function problemText(error: { code?: string; message: string }) {
  if (looksOffline(error.message)) return NO_CONNECTION;
  // Refused by a rule in the database: its words are written for the office.
  return error.code === '23514' || error.code === '42501' ? error.message : 'Could not save. Please try again.';
}
