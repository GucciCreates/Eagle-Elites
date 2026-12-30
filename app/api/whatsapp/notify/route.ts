import { NextResponse } from 'next/server';
import { apiError, isUuid } from '@/lib/api/validate';
import { drainInboxQueue } from '@/lib/messages/queue';
import { documentLabel, type DocumentKind } from '@/lib/onboarding/documents';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';
import { getWhatsAppConfig } from '@/lib/whatsapp/config';
import { sendToRecipients, type Recipient } from '@/lib/whatsapp/send';

/** "Father’s CNIC, front: The photo is blurry." for photos the office sent back. */
async function photosToRetake(service: NonNullable<ReturnType<typeof createServiceClient>>, studentId: string, relation: string | null) {
  const { data } = await service.from('student_documents').select('kind, reason').eq('student_id', studentId).eq('status', 'rejected');
  return (data ?? []).map((doc) => `${documentLabel(doc.kind as DocumentKind, relation)}: ${doc.reason ?? 'please send it again'}`).join(' ');
}

/** The office approved a student or sent something back: tells them by WhatsApp, phone alert and email. */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!service) {
    console.info('[whatsapp] skipped: SUPABASE_SERVICE_ROLE_KEY not set');
    return NextResponse.json({ ok: true, configured: false, sent: 0, failed: 0, skipped: 0, error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY' });
  }
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return apiError(401, 'Unauthorized');
  const role = await getAdminRole(service, adminId);
  if (!role) return apiError(403, 'Your role could not be verified.');
  if (role === 'accounts') return apiError(403, 'Your role can’t approve students.');

  const body = (await request.json().catch(() => null)) as { event?: unknown; studentId?: unknown } | null;
  if (!body || (body.event !== 'approval' && body.event !== 'rejection')) return apiError(400, 'Unknown event');
  if (!isUuid(body.studentId)) return apiError(400, 'A valid student is required.');

  const { data } = await service
    .from('profiles')
    .select('id, phone, full_name, whatsapp_opt_in, rejected_reason, guardian_relation')
    .eq('id', body.studentId)
    .maybeSingle();
  const recipients = data?.whatsapp_opt_in ? [data as Recipient] : [];
  let summary;
  if (body.event === 'approval') {
    summary = await sendToRecipients(service, 'approval', recipients, (r) => [r.full_name || 'Student'], (r) => `approval:${r.id}`);
  } else {
    const reason =
      (data?.rejected_reason as string | null) ||
      (await photosToRetake(service, body.studentId as string, data?.guardian_relation as string | null)) ||
      'Please check your application.';
    summary = await sendToRecipients(service, 'rejection', recipients, (r) => [r.full_name || 'Student', reason.slice(0, 200)], (r) => `rejection:${r.id}:${Date.now()}`);
  }

  // The database queued the same news for their phone and email. A failure here is retried by /api/cron/tick.
  await drainInboxQueue(service).catch((error: unknown) => console.error('[messages] not sent yet', error instanceof Error ? error.message : error));
  return NextResponse.json({ ok: true, configured: getWhatsAppConfig().configured, ...summary });
}
