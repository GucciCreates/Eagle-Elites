export type AppErrorRow = {
  error_day: string;
  source: 'rider' | 'driver' | 'admin' | 'site' | 'server';
  message: string;
  hits: number;
  last_at: string;
  last_path: string | null;
};

export type AppErrorGroup = {
  source: AppErrorRow['source'];
  message: string;
  hits: number;
  days: number;
  lastAt: string;
  lastPath: string | null;
};

/** One line per distinct error across days, most frequent first. */
export function groupAppErrors(rows: AppErrorRow[]): AppErrorGroup[] {
  const groups = new Map<string, AppErrorGroup>();
  for (const row of rows) {
    const key = `${row.source}\u0000${row.message}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { source: row.source, message: row.message, hits: row.hits, days: 1, lastAt: row.last_at, lastPath: row.last_path });
      continue;
    }
    group.hits += row.hits;
    group.days += 1;
    if (row.last_at > group.lastAt) {
      group.lastAt = row.last_at;
      group.lastPath = row.last_path;
    }
  }
  return [...groups.values()].sort((a, b) => b.hits - a.hits || b.lastAt.localeCompare(a.lastAt));
}

export const SOURCE_LABEL: Record<AppErrorRow['source'], string> = {
  rider: 'Rider app',
  driver: 'Driver app',
  admin: 'Admin',
  site: 'Website',
  server: 'Server',
};
