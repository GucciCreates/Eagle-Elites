/**
 * People who opened an account but never finished an application: where each one
 * stopped, and a reminder in plain words. The office sends reminders by hand
 * (WhatsApp or email from its own phone), or resends the confirmation email.
 */
export type SignupStep = 'confirm_email' | 'profile' | 'photos';

export type SignupUser = {
  id: string;
  email?: string | null;
  created_at: string;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  user_metadata?: Record<string, unknown> | null;
};

export type SignupProfile = { id: string; role?: string | null; status?: string | null; full_name?: string | null; phone?: string | null };

export type UnfinishedSignup = {
  id: string;
  email: string | null;
  name: string | null;
  phone: string | null;
  step: SignupStep;
  createdAt: string;
  lastSignInAt: string | null;
  lastRemindedAt: string | null;
};

export const STEP_LABEL: Record<SignupStep, string> = {
  confirm_email: 'Has not confirmed their email',
  profile: 'Started the rider form',
  photos: 'CNIC photos missing',
};

/** Where a sign-up stopped, or null once the application is in (or it isn't a rider). */
export function signupStep(user: SignupUser, profile: SignupProfile | undefined): SignupStep | null {
  if (profile?.role && profile.role !== 'student') return null;
  if (!user.email_confirmed_at) return 'confirm_email';
  if (!profile || !profile.status || profile.status === 'incomplete') return 'profile';
  if (profile.status === 'payment_pending') return 'photos';
  return null;
}

/** Unfinished sign-ups, newest first. Staff accounts (admins, drivers) are left out. */
export function unfinishedSignups({
  users,
  profiles,
  staffIds,
  reminders = new Map(),
}: {
  users: SignupUser[];
  profiles: SignupProfile[];
  staffIds: Set<string>;
  reminders?: Map<string, string>;
}): UnfinishedSignup[] {
  const byId = new Map(profiles.map((profile) => [profile.id, profile]));
  const list: UnfinishedSignup[] = [];
  for (const user of users) {
    if (staffIds.has(user.id)) continue;
    const profile = byId.get(user.id);
    const step = signupStep(user, profile);
    if (!step) continue;
    const metaName = typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
    list.push({
      id: user.id,
      email: user.email ?? null,
      name: profile?.full_name?.trim() || metaName || null,
      phone: profile?.phone?.trim() || null,
      step,
      createdAt: user.created_at,
      lastSignInAt: user.last_sign_in_at ?? null,
      lastRemindedAt: reminders.get(user.id) ?? null,
    });
  }
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** The latest reminder time per person, from activity log rows. */
export function latestReminders(rows: { details?: Record<string, unknown> | null; created_at: string }[]) {
  const latest = new Map<string, string>();
  for (const row of rows) {
    const id = typeof row.details?.user_id === 'string' ? row.details.user_id : null;
    if (id && (latest.get(id) ?? '') < row.created_at) latest.set(id, row.created_at);
  }
  return latest;
}

/** A short, friendly reminder for someone who stopped at `step`. */
export function reminderText(step: SignupStep, name: string | null, site: string) {
  const hello = name ? `Assalam o Alaikum ${name.split(/\s+/)[0]}` : 'Assalam o Alaikum';
  const login = `${site}/auth/login`;
  if (step === 'photos') {
    return `${hello}, this is Eagles Elite. Your van seat sign-up is one step from done: add the CNIC photos in your dashboard at ${login} and we'll check them. Reply here if you need help.`;
  }
  if (step === 'confirm_email') {
    return `${hello}, this is Eagles Elite. You started signing up for a van seat. Please open the confirmation email we sent (check spam too), then finish at ${login}. Reply here if it didn't arrive.`;
  }
  return `${hello}, this is Eagles Elite. You started signing up for a van seat but didn't finish. It takes about five minutes: ${login}. Reply here if you have any questions.`;
}

/** Whole days between two times, for "3 days ago". */
export const daysSince = (iso: string, nowMs: number) => Math.max(0, Math.floor((nowMs - Date.parse(iso)) / 86_400_000));
