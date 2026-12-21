import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { apiError, isUuid } from '@/lib/api/validate';
import { latestReminders, unfinishedSignups, type SignupProfile, type SignupUser } from '@/lib/admin/signups';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';

const REMINDED = 'Sent sign-up reminder';
const PAGE = 1000;
/** Most accounts read in one go (10 pages); plenty for a van service. */
const MAX_PAGES = 10;

async function requireAdmin(request: Request) {
  const service = createServiceClient();
  if (!service) return { error: apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.') };
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return { error: apiError(401, 'Unauthorized') };
  const role = await getAdminRole(service, adminId);
  if (role !== 'owner' && role !== 'operations') return { error: apiError(403, 'Your role can’t manage sign-ups.') };
  return { service, adminId };
}

async function allUsers(service: SupabaseClient) {
  const users: SignupUser[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw new Error(error.message);
    users.push(...(data.users as SignupUser[]));
    if (data.users.length < PAGE) break;
  }
  return users;
}

async function allProfiles(service: SupabaseClient) {
  const profiles: SignupProfile[] = [];
  for (let from = 0; from < PAGE * MAX_PAGES; from += PAGE) {
    const { data, error } = await service.from('profiles').select('id, role, status, full_name, phone').order('id').range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    profiles.push(...((data ?? []) as SignupProfile[]));
    if (!data || data.length < PAGE) break;
  }
  return profiles;
}

/** Accounts that started signing up and never sent an application, newest first. */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return auth.error;
  const { service } = auth;
  try {
    const [users, profiles, admins, drivers, reminders] = await Promise.all([
      allUsers(service),
      allProfiles(service),
      service.from('admin_users').select('id'),
      service.from('drivers').select('id'),
      service.from('admin_activity_log').select('details, created_at').eq('action', REMINDED).order('created_at', { ascending: false }).limit(1000),
    ]);
    if (admins.error || drivers.error) throw new Error((admins.error ?? drivers.error)!.message);
    const staffIds = new Set([...(admins.data ?? []), ...(drivers.data ?? [])].map((row) => row.id as string));
    const signups = unfinishedSignups({ users, profiles, staffIds, reminders: latestReminders(reminders.error ? [] : (reminders.data ?? [])) });
    return NextResponse.json({ ok: true, signups });
  } catch (error) {
    console.error('[signups] list failed', error instanceof Error ? error.message : error);
    return apiError(500, 'Could not load sign-ups. Try again.');
  }
}

/**
 * POST { id, action: "resend" } sends the confirmation email again.
 * POST { id, action: "reminded", channel } records a reminder the office sent
 * from its own phone, so the list shows when someone was last reminded.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return auth.error;
  const { service, adminId } = auth;

  let body: { id?: unknown; action?: unknown; channel?: unknown };
  try {
    body = await request.json();
  } catch {
    return apiError(400, 'Invalid JSON');
  }
  if (!isUuid(body.id) || (body.action !== 'resend' && body.action !== 'reminded')) return apiError(400, 'Choose a person and an action.');
  const channel = body.action === 'resend' ? 'confirmation email' : body.channel === 'whatsapp' ? 'WhatsApp' : 'email';

  const { data: found, error: findError } = await service.auth.admin.getUserById(body.id);
  if (findError || !found.user) return apiError(404, 'That account no longer exists.');
  const person = found.user;

  if (body.action === 'resend') {
    if (person.email_confirmed_at) return apiError(409, 'This email is already confirmed.');
    if (!person.email) return apiError(400, 'This account has no email address.');
    const { error } = await service.auth.resend({ type: 'signup', email: person.email, options: { emailRedirectTo: `${new URL(request.url).origin}/auth/confirm` } });
    if (error) {
      const rateLimited = /rate|seconds|too many/i.test(error.message);
      return apiError(
        rateLimited ? 429 : 502,
        rateLimited ? 'An email was sent very recently. Wait a minute and try again.' : 'Could not send the email. Try again later.',
      );
    }
  }

  // Only the admin's email for the log: never let it fail a reminder that already went out.
  const adminEmail = await service.auth.admin
    .getUserById(adminId)
    .then(({ data }) => data.user?.email ?? 'Admin')
    .catch(() => 'Admin');
  const name = typeof person.user_metadata?.full_name === 'string' && person.user_metadata.full_name.trim() ? person.user_metadata.full_name.trim() : (person.email ?? 'Rider');
  const at = new Date().toISOString();
  await service.from('admin_activity_log').insert({ admin_id: adminId, action: REMINDED, details: { user_id: person.id, channel, student_name: name, admin: adminEmail } });
  return NextResponse.json({ ok: true, remindedAt: at });
}
