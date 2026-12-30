import type { SupabaseClient } from '@supabase/supabase-js';
import { UPLOAD_BUCKETS } from '@/lib/storage/orphans';
import { isMissingSchema } from '@/lib/supabase/missing-schema';

/** Accounts done in one run; the rest go in the next. */
const PER_RUN = 25;

/**
 * Removes the CNIC photos, passport photo and receipts of deleted accounts. The
 * database lists those accounts (delete_my_account), but only the server can
 * delete files. An account that fails stays on the list for the next run.
 */
export async function removeDeletedFiles(service: SupabaseClient) {
  const { data, error } = await service.from('deleted_accounts').select('id').is('files_gone_at', null).order('deleted_at').limit(PER_RUN);
  if (error) return isMissingSchema(error) ? { accounts: 0, failed: 0 } : { accounts: 0, failed: 1 };
  let accounts = 0;
  for (const { id } of data as { id: string }[]) {
    if (!(await emptyFolders(service, id))) continue;
    const { error: notNoted } = await service.from('deleted_accounts').update({ files_gone_at: new Date().toISOString() }).eq('id', id);
    if (!notNoted) accounts += 1;
  }
  return { accounts, failed: data.length - accounts };
}

/** Uploads are stored as "<student id>/<file>" in every bucket. */
async function emptyFolders(service: SupabaseClient, id: string) {
  // Without an id this would be the whole bucket.
  if (!id) return false;
  for (const { bucket } of UPLOAD_BUCKETS) {
    const { data: files, error } = await service.storage.from(bucket).list(id, { limit: 1000 });
    if (error) return false;
    if (!files.length) continue;
    const { error: kept } = await service.storage.from(bucket).remove(files.map((file) => `${id}/${file.name}`));
    if (kept) return false;
  }
  return true;
}
