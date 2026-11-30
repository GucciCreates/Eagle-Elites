import type { SupabaseClient, User } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { destinationFor, nameFromUser } from '@/lib/auth/destination';
import { AUTH_NOTICES, friendlyAuthError } from '@/lib/auth/form';

type Tables = Partial<Record<'admin_users' | 'drivers' | 'profiles', Record<string, unknown> | null>>;

/** Just enough of the Supabase query builder for destinationFor. */
function fakeSupabase(tables: Tables, failInsert = false) {
  const inserted: Record<string, unknown>[] = [];
  const client = {
    from(table: keyof Tables) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data: tables[table] ?? null, error: null }),
        insert: async (row: Record<string, unknown>) => {
          inserted.push(row);
          return { error: failInsert ? { message: 'denied' } : null };
        },
        update: () => ({ eq: async () => ({ error: null }) }),
      };
      return chain;
    },
  };
  return { client: client as unknown as SupabaseClient, inserted };
}

const user = (meta: Record<string, unknown> = {}) =>
  ({ id: 'u1', email: 'ayesha@example.com', user_metadata: meta }) as unknown as User;

describe('destinationFor', () => {
  it('creates a profile for a student confirming their email for the first time', async () => {
    const { client, inserted } = fakeSupabase({});
    const result = await destinationFor(client, user({ full_name: 'Ayesha Khan' }), 'student');
    expect(result).toEqual({ ok: true, path: '/onboarding/profile' });
    expect(inserted[0]).toMatchObject({ id: 'u1', full_name: 'Ayesha Khan', role: 'student', status: 'incomplete' });
  });

  it('sends returning students to the step that matches their status', async () => {
    const { client, inserted } = fakeSupabase({ profiles: { id: 'u1', role: 'student', status: 'payment_pending', full_name: 'A' } });
    expect(await destinationFor(client, user(), 'student')).toEqual({ ok: true, path: '/onboarding/payment' });
    expect(inserted).toEqual([]);
  });

  it('sends admins and drivers to their own dashboards from the student login', async () => {
    expect(await destinationFor(fakeSupabase({ admin_users: { id: 'u1' } }).client, user(), 'student')).toEqual({ ok: true, path: '/admin/dashboard' });
    expect(await destinationFor(fakeSupabase({ drivers: { id: 'u1' } }).client, user(), 'student')).toEqual({ ok: true, path: '/driver/dashboard' });
  });

  it('refuses the wrong portal and non-student profiles', async () => {
    expect(await destinationFor(fakeSupabase({}).client, user(), 'admin')).toEqual({ ok: false, reason: 'admin_only' });
    expect(await destinationFor(fakeSupabase({}).client, user({ account_type: 'driver' }), 'student')).toEqual({ ok: false, reason: 'driver_only' });
    expect(await destinationFor(fakeSupabase({ profiles: { id: 'u1', role: 'admin' } }).client, user(), 'student')).toEqual({ ok: false, reason: 'not_student' });
  });

  it('reports a failed profile insert instead of continuing', async () => {
    expect(await destinationFor(fakeSupabase({}, true).client, user(), 'student')).toEqual({ ok: false, reason: 'setup_failed' });
  });
});

describe('sign-in messages', () => {
  it('names new profiles from what the student typed, then Google, then the email', () => {
    expect(nameFromUser(user({ full_name: ' Ali Raza ' }))).toBe('Ali Raza');
    expect(nameFromUser(user({ name: 'Ali from Google' }))).toBe('Ali from Google');
    expect(nameFromUser(user())).toBe('ayesha');
  });

  it('has a message for every reason a sign-in can be refused', () => {
    for (const code of ['admin_only', 'driver_only', 'setup_failed', 'not_student', 'link_invalid', 'google_unavailable']) {
      expect(AUTH_NOTICES[code]?.text).toBeTruthy();
    }
  });

  it('explains Google being switched off and email sending failures', () => {
    expect(friendlyAuthError(new Error('Unsupported provider: provider is not enabled'), 'x')).toMatch(/Google sign-in isn’t switched on/);
    expect(friendlyAuthError(new Error('Error sending confirmation email'), 'x')).toMatch(/couldn’t send the email/);
  });
});
