import { describe, expect, it } from 'vitest';
import { orphanedFiles } from '@/lib/storage/orphans';

const now = Date.parse('2026-12-11T00:00:00Z');
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();

describe('orphanedFiles', () => {
  const files = [
    { path: 'u1/fee-2026-11-1.jpg', createdAt: daysAgo(45) },
    { path: 'u1/fee-2026-11-2.jpg', createdAt: daysAgo(45) },
    { path: 'u2/fee-2026-12-1.jpg', createdAt: daysAgo(3) },
    { path: 'u3/odd.jpg', createdAt: null },
  ];

  it('keeps files a record points to', () => {
    expect(orphanedFiles(files, new Set(['u1/fee-2026-11-1.jpg']), now).map((f) => f.path)).toEqual(['u1/fee-2026-11-2.jpg']);
  });
  it('keeps recent uploads and files with no upload time', () => {
    expect(orphanedFiles(files, new Set(), now, 30).map((f) => f.path)).toEqual(['u1/fee-2026-11-1.jpg', 'u1/fee-2026-11-2.jpg']);
  });
  it('respects a shorter grace period', () => {
    expect(orphanedFiles(files, new Set(), now, 1)).toHaveLength(3);
  });
});
