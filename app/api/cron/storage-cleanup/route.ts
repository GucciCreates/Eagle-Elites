import { NextResponse, connection } from 'next/server';
import { safeEqual } from '@/lib/api/validate';
import { createServiceClient } from '@/lib/supabase/service';
import { listBucket, orphanedFiles, referencedPaths, UPLOAD_BUCKETS } from '@/lib/storage/orphans';

/** Most files removed in one run, so a mistake can't empty a bucket. */
const MAX_DELETE = 200;

/**
 * Weekly tidy-up of upload buckets (Vercel Cron, see vercel.json): deletes
 * photos and PDFs no record points to, once they are 30 days old. These come
 * from saves that failed after the upload and from replaced onboarding
 * photos. Add ?dry=1 to only report what would go.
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

  const dry = new URL(request.url).searchParams.get('dry') === '1';
  const now = Date.now();
  const report: Record<string, { files: number; orphaned: number; deleted: number; error?: string }> = {};
  let budget = MAX_DELETE;

  for (const { bucket, refs } of UPLOAD_BUCKETS) {
    try {
      const [files, referenced] = await Promise.all([listBucket(service, bucket), referencedPaths(service, refs)]);
      const orphans = orphanedFiles(files, referenced, now);
      const take = dry ? [] : orphans.slice(0, budget).map((file) => file.path);
      let deleted = 0;
      for (let i = 0; i < take.length; i += 100) {
        const { data, error } = await service.storage.from(bucket).remove(take.slice(i, i + 100));
        if (error) throw new Error(error.message);
        deleted += data?.length ?? 0;
      }
      budget -= deleted;
      report[bucket] = { files: files.length, orphaned: orphans.length, deleted };
    } catch (error) {
      // A bucket that doesn't exist yet, or a failed read: skip it, delete nothing there.
      report[bucket] = { files: 0, orphaned: 0, deleted: 0, error: error instanceof Error ? error.message : 'failed' };
    }
  }
  console.info(`[cron] storage cleanup${dry ? ' (dry run)' : ''}`, JSON.stringify(report));
  return NextResponse.json({ ok: true, dry, buckets: report });
}
