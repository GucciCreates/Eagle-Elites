import { NextResponse } from 'next/server';
import { apiError } from '@/lib/api/validate';
import { siteUrl } from '@/lib/brand';
import { messageEmail } from '@/lib/email/message';
import { emailsToday } from '@/lib/email/outbox';
import { createMailer, emailConfig } from '@/lib/email/send';
import { isMissingSchema } from '@/lib/ops/publish-plan';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';

async function staff(request: Request) {
  const service = createServiceClient();
  if (!service) return { refused: apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.') };
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return { refused: apiError(401, 'Unauthorized') };
  const role = await getAdminRole(service, adminId);
  if (role !== 'owner' && role !== 'operations') return { refused: apiError(403, 'Only operations staff and owners can see this.') };
  return { service, adminId };
}

/** GET: whether student emails are switched on, and how many went out today. */
export async function GET(request: Request) {
  const { service, refused } = await staff(request);
  if (refused) return refused;
  const config = emailConfig();
  const today = await emailsToday(service);
  return NextResponse.json({
    ok: true,
    on: Boolean(config),
    from: config?.from ?? null,
    limit: config?.limit ?? null,
    sent: today.count,
    needsUpdate: isMissingSchema(today.error),
  });
}

/** POST: a test email, only ever to the person who asked for it. */
export async function POST(request: Request) {
  const { service, adminId, refused } = await staff(request);
  if (refused) return refused;
  const mailer = createMailer();
  if (!mailer) return apiError(503, 'Student emails aren’t switched on yet.');
  try {
    const { data, error } = await service.auth.admin.getUserById(adminId);
    const to = data?.user?.email;
    if (error || !to) return apiError(400, 'Your account has no email address.');
    const sent = await mailer.send({
      to,
      ...messageEmail(
        { kind: 'test', title: 'Student emails are working', body: 'This is a test from Setup › Reminders. Students will get their messages looking like this.', url: '/admin/dashboard' },
        siteUrl(),
      ),
    });
    return sent.result === 'ok' ? NextResponse.json({ ok: true, to }) : apiError(502, sent.reason);
  } finally {
    mailer.close();
  }
}
