import { describe, expect, it } from 'vitest';
import { daysSince, latestReminders, reminderText, signupStep, unfinishedSignups, type SignupUser } from '@/lib/admin/signups';

const user = (id: string, extra: Partial<SignupUser> = {}): SignupUser => ({ id, email: `${id}@example.test`, created_at: '2026-12-01T10:00:00Z', email_confirmed_at: '2026-12-01T10:05:00Z', ...extra });

describe('signupStep', () => {
  it('waits on the email first', () => {
    expect(signupStep(user('a', { email_confirmed_at: null }), undefined)).toBe('confirm_email');
  });
  it('is the rider form with no profile or an incomplete one', () => {
    expect(signupStep(user('a'), undefined)).toBe('profile');
    expect(signupStep(user('a'), { id: 'a', role: 'student', status: 'incomplete' })).toBe('profile');
  });
  it('is the payment step after the form', () => {
    expect(signupStep(user('a'), { id: 'a', role: 'student', status: 'payment_pending' })).toBe('payment');
  });
  it('is done once the application is in, and ignores non-riders', () => {
    for (const status of ['pending', 'active', 'rejected']) expect(signupStep(user('a'), { id: 'a', role: 'student', status })).toBeNull();
    expect(signupStep(user('a'), { id: 'a', role: 'admin', status: 'incomplete' })).toBeNull();
  });
});

describe('unfinishedSignups', () => {
  it('lists unfinished riders newest first, without staff, with names and reminders', () => {
    const list = unfinishedSignups({
      users: [
        user('old', { created_at: '2026-11-01T00:00:00Z', user_metadata: { full_name: ' Sara Khan ' } }),
        user('new', { created_at: '2026-12-05T00:00:00Z', email_confirmed_at: null }),
        user('done'),
        user('driver'),
      ],
      profiles: [
        { id: 'old', role: 'student', status: 'incomplete', phone: '0300 1234567' },
        { id: 'done', role: 'student', status: 'active' },
      ],
      staffIds: new Set(['driver']),
      reminders: new Map([['old', '2026-12-08T09:00:00Z']]),
    });
    expect(list.map((row) => [row.id, row.step])).toEqual([
      ['new', 'confirm_email'],
      ['old', 'profile'],
    ]);
    expect(list[1]).toMatchObject({ name: 'Sara Khan', phone: '0300 1234567', lastRemindedAt: '2026-12-08T09:00:00Z' });
  });
});

describe('latestReminders', () => {
  it('keeps the newest time per person', () => {
    const map = latestReminders([
      { details: { user_id: 'a' }, created_at: '2026-12-01T00:00:00Z' },
      { details: { user_id: 'a' }, created_at: '2026-12-03T00:00:00Z' },
      { details: { other: 1 }, created_at: '2026-12-04T00:00:00Z' },
    ]);
    expect([...map]).toEqual([['a', '2026-12-03T00:00:00Z']]);
  });
});

describe('reminderText', () => {
  it('greets by first name and links to sign in', () => {
    const text = reminderText('profile', 'Sara Khan', 'https://example.test');
    expect(text).toMatch(/^Assalam o Alaikum Sara, this is Eagle Elites/);
    expect(text).toContain('https://example.test/auth/login');
  });
  it('fits the step', () => {
    expect(reminderText('payment', null, 'https://x.test')).toMatch(/payment receipt/);
    expect(reminderText('confirm_email', null, 'https://x.test')).toMatch(/confirmation email/);
  });
});

describe('daysSince', () => {
  it('counts whole days and never goes negative', () => {
    const now = Date.parse('2026-12-11T12:00:00Z');
    expect(daysSince('2026-12-08T13:00:00Z', now)).toBe(2);
    expect(daysSince('2026-12-12T00:00:00Z', now)).toBe(0);
  });
});
