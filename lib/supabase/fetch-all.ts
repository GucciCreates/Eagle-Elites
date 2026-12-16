/**
 * Reads every row of a query, a page at a time, so a list never stops at
 * Supabase's 1,000-row cap. `page(from, to)` must order its rows the same way
 * every time (for example by id), or a page can skip or repeat a row.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  { size = 1000, max = 50_000 }: { size?: number; max?: number } = {},
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return { data: rows, error: null };
}
