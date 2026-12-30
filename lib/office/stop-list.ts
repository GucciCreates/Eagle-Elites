import type { RideTime } from '@/lib/rides';

/** One stop while the office is editing. `id` is empty for a new one. */
export type EditStop = { key: string; id: string | null; name: string; time: string };
export type EditArea = { key: string; area: string; stops: EditStop[] };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
let count = 0;
export const newKey = () => `k${(count += 1)}`;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** An arrival's stops by home area, both in the order the van gets there. `shift`: that many minutes later. */
export function areasFrom(time: RideTime | undefined, shift = 0): EditArea[] {
  const areas: EditArea[] = [];
  for (const stop of time?.stops ?? []) {
    const at = Math.min(Math.max(minutes(stop.time) + shift, 0), 24 * 60 - 1);
    let area = areas.find((item) => same(item.area, stop.area ?? ''));
    if (!area) areas.push((area = { key: newKey(), area: stop.area ?? '', stops: [] }));
    area.stops.push({ key: newKey(), id: stop.id, name: stop.plain ?? stop.name, time: `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}` });
  }
  return areas;
}
export const minutesBetween = (from: string, to: string) => minutes(to) - minutes(from);

const TIME = /(?<![\d:.])(\d{1,2})(?:\s*[:.]\s*(\d{2}))?\s*([ap])\.?\s*m\b\.?|(?<![\d:.])(\d{1,2})[:.](\d{2})(?![\d:.])/i;

/** "8:15 AM"; without AM or PM, the latest that is still before the arrival, or a guess by the hour. */
function clock(match: RegExpExecArray, before: string): string | null {
  const hour = Number(match[1] ?? match[4]);
  const minute = Number(match[2] ?? match[5] ?? 0);
  if (hour > 23 || minute > 59) return null;
  const half = match[3]?.toLowerCase();
  if (half && (hour < 1 || hour > 12)) return null;
  const write = (value: number) => `${String(value).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  if (half) return write((hour % 12) + (half === 'p' ? 12 : 0));
  if (hour === 0 || hour > 12) return write(hour);
  const [am, pm] = [write(hour % 12), write((hour % 12) + 12)];
  if (before) return pm < before ? pm : am;
  return hour === 12 || hour < 5 ? pm : am;
}

/**
 * Reads a list as the office posts it: one stop on a line with its time before
 * or after it. A line without a time is the area of the stops below it.
 */
export function readList(text: string, before: string): { area: string | null; name: string; time: string }[] {
  const found: { area: string | null; name: string; time: string }[] = [];
  let area: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    // Bullets, ticks, numbering and WhatsApp's bold stars.
    const line = raw.replace(/[*_\u200e\u200f]/g, '').replace(/^\s*(?:\d{1,3}[.)](?=\s)|[^\p{L}\p{N}(]+)\s*/u, '').trim();
    if (!line) continue;
    const match = TIME.exec(line);
    const time = match && clock(match, before);
    const edges = (value: string) => value.replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})]+$/gu, '').replace(/\s+/g, ' ');
    if (!match || !time) {
      if (edges(line)) area = edges(line).slice(0, 40);
      continue;
    }
    const name = edges([line.slice(0, match.index), line.slice(match.index + match[0].length)].map(edges).filter(Boolean).join(' ')).slice(0, 80);
    if (name) found.push({ area, name, time });
  }
  return found;
}

/** The read stops put in: a known name gets its new time, the others are added to their area. */
export function putIn(areas: EditArea[], list: ReturnType<typeof readList>, known: { name: string; area: string | null }[]): EditArea[] {
  const next = areas.map((area) => ({ ...area, stops: [...area.stops] }));
  for (const item of list) {
    const home = next.find((area) => (item.area === null || same(area.area, item.area)) && area.stops.some((stop) => same(stop.name, item.name)));
    if (home) {
      home.stops = home.stops.map((stop) => (same(stop.name, item.name) ? { ...stop, time: item.time } : stop));
      continue;
    }
    // Another arrival may already say which area it is in.
    const name = item.area ?? known.find((stop) => same(stop.name, item.name))?.area ?? '';
    let area = next.find((group) => same(group.area, name));
    if (!area) next.push((area = { key: newKey(), area: name, stops: [] }));
    area.stops.push({ key: newKey(), id: null, name: item.name, time: item.time });
  }
  return next.filter((area) => area.stops.length > 0);
}
