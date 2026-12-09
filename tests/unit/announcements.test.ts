import { describe, expect, it } from 'vitest';
import { countUnread, isAfter, latestSeen } from '@/lib/student/announcements';

const notes = [
  { created_at: '2026-12-09T09:00:00.123456+00:00' },
  { created_at: '2026-12-08T09:00:00+00:00' },
  { created_at: '2026-12-01T09:00:00+00:00' },
];

describe('announcement read state', () => {
  it('treats nothing seen as everything unread', () => {
    expect(countUnread(notes, '')).toBe(3);
  });

  it('counts only announcements after the last one opened', () => {
    expect(countUnread(notes, '2026-12-08T09:00:00+00:00')).toBe(1);
    expect(countUnread(notes, notes[0].created_at)).toBe(0);
  });

  it('compares times, not text, so the database and browser formats agree', () => {
    // Postgres returns "+00:00"; JavaScript writes "Z" with milliseconds.
    expect(isAfter('2026-12-08T09:00:00+00:00', '2026-12-08T09:00:00.000Z')).toBe(false);
    expect(countUnread(notes, '2026-12-08T14:00:00+05:00')).toBe(1);
  });

  it('keeps the later of the device and account records', () => {
    expect(latestSeen('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z')).toBe('2026-12-08T00:00:00Z');
    expect(latestSeen('2026-12-08T00:00:00Z', '2026-12-01T00:00:00Z')).toBe('2026-12-08T00:00:00Z');
    expect(latestSeen('', null)).toBe('');
  });

  it('ignores an unreadable announcement time', () => {
    expect(isAfter('not a date', '')).toBe(false);
  });
});
