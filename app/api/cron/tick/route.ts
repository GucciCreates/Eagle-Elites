import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { drainInboxQueue, queueFeeDays, queueUnfinishedSignups } from '@/lib/messages/queue';
import { removeDeletedFiles } from '@/lib/storage/deleted-accounts';
import { createServiceClient } from '@/lib/supabase/service';

/**
 * Sends what is waiting: news for new students that couldn't go at once
 * (/api/whatsapp/notify sends it the moment the office decides), and phone
 * alerts about fees and changed times, and one reminder to finish signing up. Also removes the photos and receipts of
 * deleted accounts. Called daily at 9 AM by Vercel, and every 5 minutes by
 * Supabase pg_cron `eagles-elite-reminders` once its Vault secrets are saved.
 */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization') ?? '';
  if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  const service = createServiceClient();
  if (!service) return NextResponse.json({ ok: true, skipped: 'service role key missing' });

  const [feeDays, unfinished] = await Promise.all([queueFeeDays(service), queueUnfinishedSignups(service)]);
  const [drained, deletedFiles] = await Promise.all([drainInboxQueue(service), removeDeletedFiles(service)]);
  return NextResponse.json({ ok: true, feeDays, unfinished, drained, deletedFiles });
}
