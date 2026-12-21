import { NextResponse } from 'next/server';
import { apiError } from '@/lib/api/validate';
import { drainInboxQueue } from '@/lib/reminders/queue';
import { createServiceClient, getAdminFromRequest, getAdminRole } from '@/lib/supabase/service';

/**
 * POST /api/admin/reminders/drain
 * Lets operations staff and owners flush queued inbox messages right now.
 */
export async function POST(request: Request) {
  const service = createServiceClient();
  if (!service) return apiError(503, 'Server is missing SUPABASE_SERVICE_ROLE_KEY.');
  const adminId = await getAdminFromRequest(request, service);
  if (!adminId) return apiError(401, 'Unauthorized');
  const role = await getAdminRole(service, adminId);
  if (role !== 'owner' && role !== 'operations') return apiError(403, 'Only operations staff and owners can send reminders.');

  const drained = await drainInboxQueue(service);
  return NextResponse.json({ ok: true, drained });
}
