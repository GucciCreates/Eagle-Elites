import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { removeDeletedFiles } from '@/lib/storage/deleted-accounts';
import { UPLOAD_BUCKETS } from '@/lib/storage/orphans';

type Files = Record<string, Record<string, string[]>>;

function fakeService(ids: string[], files: Files, broken?: { bucket: string; id: string }) {
  const done: string[] = [];
  const service = {
    from: () => ({
      select: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: ids.map((id) => ({ id })), error: null }) }) }) }),
      update: () => ({ eq: async (_: string, id: string) => { done.push(id); return { error: null }; } }),
    }),
    storage: {
      from: (bucket: string) => ({
        list: async (id: string) => ({ data: (files[bucket]?.[id] ?? []).map((name) => ({ name })), error: null }),
        remove: async (paths: string[]) => {
          if (broken?.bucket === bucket && paths[0].startsWith(broken.id)) return { error: { message: 'timeout' } };
          for (const path of paths) {
            const [id, name] = path.split('/');
            files[bucket][id] = files[bucket][id].filter((file) => file !== name);
          }
          return { error: null };
        },
      }),
    },
  };
  return { service: service as unknown as SupabaseClient, done };
}

const some = (): Files => ({
  'student-documents': { gone: ['front.jpg', 'back.jpg'], stays: ['front.jpg'] },
  'student-photos': { gone: ['me.jpg'], stays: ['me.jpg'] },
  'fee-receipts': { gone: ['fee-1.jpg'] },
});

describe('removeDeletedFiles', () => {
  it('empties the folders of deleted accounts and nobody else’s', async () => {
    const files = some();
    const { service, done } = fakeService(['gone'], files);
    expect(await removeDeletedFiles(service)).toEqual({ accounts: 1, failed: 0 });
    expect(files).toEqual({ 'student-documents': { gone: [], stays: ['front.jpg'] }, 'student-photos': { gone: [], stays: ['me.jpg'] }, 'fee-receipts': { gone: [] } });
    expect(done).toEqual(['gone']);
  });
  it('leaves an account on the list when a file could not go', async () => {
    const { service, done } = fakeService(['gone', 'other'], some(), { bucket: 'student-photos', id: 'gone' });
    expect(await removeDeletedFiles(service)).toEqual({ accounts: 1, failed: 1 });
    expect(done).toEqual(['other']);
  });
  it('looks in every place students upload to', () => {
    expect(UPLOAD_BUCKETS.map(({ bucket }) => bucket)).toEqual(expect.arrayContaining(['student-documents', 'student-photos', 'fee-receipts', 'payment-proofs']));
  });
  it('does nothing before the database update', async () => {
    const service = { from: () => ({ select: () => ({ is: () => ({ order: () => ({ limit: async () => ({ data: null, error: { code: 'PGRST205', message: 'not found' } }) }) }) }) }) };
    expect(await removeDeletedFiles(service as unknown as SupabaseClient)).toEqual({ accounts: 0, failed: 0 });
  });
});
