import type { SupabaseClient } from '@supabase/supabase-js';
import { toProofPath } from '@/lib/storage/proofs';

export type StoredFile = { path: string; createdAt: string | null };

/** Where each private upload bucket's files are recorded. */
export const UPLOAD_BUCKETS: { bucket: string; refs: { table: string; column: string }[] }[] = [
  { bucket: 'fee-receipts', refs: [{ table: 'fee_receipts', column: 'proof_path' }] },
  { bucket: 'student-documents', refs: [{ table: 'student_documents', column: 'path' }] },
  {
    bucket: 'student-photos',
    refs: [
      { table: 'student_documents', column: 'path' },
      { table: 'profiles', column: 'photo_path' },
    ],
  },
  { bucket: 'expense-receipts', refs: [{ table: 'vehicle_expenses', column: 'receipt_path' }] },
  {
    bucket: 'payment-proofs',
    refs: [
      { table: 'profiles', column: 'payment_proof_url' },
      { table: 'profiles', column: 'student_id_card_path' },
    ],
  },
];

const DAY = 86_400_000;

/**
 * Files no record points to and older than the grace period (so an upload
 * whose record is still being saved is never touched). Rejected receipts keep
 * their rows, so their photos stay; files of a failed save or a replaced
 * photo go. A file with no upload time is kept.
 */
export function orphanedFiles(files: StoredFile[], referenced: Set<string>, nowMs: number, graceDays = 30) {
  return files.filter((file) => {
    if (referenced.has(file.path)) return false;
    const at = file.createdAt ? Date.parse(file.createdAt) : NaN;
    return !Number.isNaN(at) && nowMs - at > graceDays * DAY;
  });
}

const PAGE = 1000;

/** Every file in a bucket, one folder deep ("<user id>/<file>"), as uploads are stored. */
export async function listBucket(service: SupabaseClient, bucket: string): Promise<StoredFile[]> {
  const files: StoredFile[] = [];
  const folders: string[] = [];
  const walk = async (prefix: string, collectFolders: boolean) => {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await service.storage.from(bucket).list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw new Error(`${bucket}: ${error.message}`);
      for (const item of data ?? []) {
        const path = prefix ? `${prefix}/${item.name}` : item.name;
        if (item.id === null) {
          if (collectFolders) folders.push(path);
        } else if (item.name !== '.emptyFolderPlaceholder') {
          files.push({ path, createdAt: item.created_at ?? null });
        }
      }
      if (!data || data.length < PAGE) return;
    }
  };
  await walk('', true);
  for (const folder of folders) await walk(folder, false);
  return files;
}

/** Every path a bucket's records point to. Throws if any read fails, so nothing is deleted on a partial list. */
export async function referencedPaths(service: SupabaseClient, refs: { table: string; column: string }[]) {
  const paths = new Set<string>();
  for (const { table, column } of refs) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await service.from(table).select(column).not(column, 'is', null).order('id').range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}.${column}: ${error.message}`);
      for (const row of (data ?? []) as unknown as Record<string, string | null>[]) {
        const path = toProofPath(row[column]);
        if (path) paths.add(path);
      }
      if (!data || data.length < PAGE) break;
    }
  }
  return paths;
}
