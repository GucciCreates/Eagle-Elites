import { addDays } from '@/lib/date/pakistan';

/**
 * Reading what the office pastes from Excel or uploads as a CSV. Nothing here
 * guesses: a cell that could mean two things comes back as a problem.
 */

/** Rows of cells, the first one being the column names. */
export type Grid = string[][];

const clean = (cell: string) => cell.replace(/[\u00a0\u200b\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();

/** Excel pastes tabs; a CSV has commas, or semicolons on some computers. */
function separator(text: string): string {
  let quoted = false;
  const count: Record<string, number> = { '\t': 0, ',': 0, ';': 0 };
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '\n' && Object.values(count).some(Boolean)) break;
    else if (!quoted && char in count) count[char] += 1;
  }
  if (count['\t']) return '\t';
  return count[';'] > count[','] ? ';' : ',';
}

/** Splits pasted cells or a CSV into rows. Empty rows stay, so row numbers match the sheet. */
export function readGrid(source: string): Grid {
  const text = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const split = separator(text);
  const rows: Grid = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let touched = false;
  const endCell = () => {
    row.push(clean(cell));
    cell = '';
    touched = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && !touched) {
      quoted = true;
      touched = true;
    } else if (char === split) endCell();
    else if (char === '\n') {
      endCell();
      rows.push(row);
      row = [];
    } else {
      cell += char;
      if (char !== ' ') touched = true;
    }
  }
  if (cell || row.length) {
    endCell();
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every((value) => !value)) rows.pop();
  return rows;
}

/** One cell for a CSV file. A leading = + - @ would run as a formula in Excel. */
const csvCell = (value: string) => {
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
/** The mark at the start makes Excel read the file as UTF-8. */
export const toCsv = (rows: Grid) => `\ufeff${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

/** For comparing names: capitals, spaces and punctuation don't count. */
export const key = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/* ---------- cells ---------- */

/** `value` when it reads, `problem` when it doesn't. An empty cell is never passed in here. */
export type Read<T> = { value: T; problem?: undefined } | { value?: undefined; problem: string };
const bad = (problem: string): { problem: string } => ({ problem });

/** "No", "none" or "-": the office saying there isn't one. */
export const saysNone = (text: string) => /^(no|none|nil|off|-+|–|—|x|n\/?a|no (service|shift|van))$/i.test(text.trim());

export function readNumber(text: string, min: number, max: number, what: string): Read<number> {
  const plain = text.replace(/^(pkr|rs\.?)\s*/i, '').replace(/\s*(pkr|rs\.?|rupees|seats?|mins?|minutes?|\/-)$/i, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(/\.0+$/, '');
  if (!/^\d+$/.test(plain)) return bad(`“${text}” is not a whole number.`);
  const value = Number(plain);
  return value < min || value > max ? bad(`${what} must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')}.`) : { value };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "07:05". `hint` is the leg, because "2:30" alone could be night or afternoon. */
export function readTime(text: string, hint: 'morning' | 'evening'): Read<string> {
  const match = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?\s*(m)?\.?$/i.exec(text.trim());
  if (!match || (match[4] && !match[3])) return bad(`“${text}” is not a time. Write it like 8:00 AM.`);
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const half = match[3]?.toLowerCase();
  if (minute > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return bad(`“${text}” is not a time. Write it like 8:00 AM.`);
  if (half) hour = (hour % 12) + (half === 'p' ? 12 : 0);
  else if (match[2] === undefined) return bad(`“${text}” is not a full time. Write it like ${hour}:00 AM.`);
  else if (hour === 0 || hour < 6 || (hint === 'evening' && hour < 12)) return bad(`“${text}” could be morning or afternoon. Write AM or PM after it.`);
  return { value: `${pad(hour)}:${pad(minute)}` };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Day first, as in Pakistan. Returns YYYY-MM-DD. */
export function readDate(text: string): Read<string> {
  const plain = text.trim().replace(/^(mon|tues?|wed(nes)?|thu(rs)?|fri|sat(ur)?|sun)(day)?,?\s+/i, '');
  let year = 0, month = 0, day = 0;
  let match: RegExpExecArray | null;
  if ((match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(plain))) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(plain))) {
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (month > 12 && day <= 12) return bad(`“${text}” has the month first. Write the day first, like ${month} ${MONTHS[day - 1].replace(/^./, (c) => c.toUpperCase())} ${year < 100 ? 2000 + year : year}.`);
  } else if ((match = /^(\d{1,2})(?:st|nd|rd|th)?[-/. ]*([a-z]{3,9})\.?,?[-/. ]*(\d{4}|\d{2})$/i.exec(plain))) [day, month, year] = [Number(match[1]), MONTHS.indexOf(match[2].slice(0, 3).toLowerCase()) + 1, Number(match[3])];
  else if ((match = /^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(plain))) [day, month, year] = [Number(match[2]), MONTHS.indexOf(match[1].slice(0, 3).toLowerCase()) + 1, Number(match[3])];
  else return bad(`“${text}” is not a full date. Write it like 15 Jan 2027.`);
  if (year < 100) year += 2000;
  const iso = `${year}-${pad(month)}-${pad(day)}`;
  const real = new Date(`${iso}T00:00:00Z`);
  return month < 1 || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== iso ? bad(`“${text}” is not a real date. Write it like 15 Jan 2027.`) : { value: iso };
}

export const dateWords = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1].replace(/^./, (c) => c.toUpperCase())} ${iso.slice(0, 4)}`;

const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const dayOf = (word: string) => (word.length < 3 ? -1 : DAY_NAMES.findIndex((name) => name.startsWith(word) || (name === 'thursday' && /^thurs?$/.test(word)) || (name === 'tuesday' && word === 'tues')));

/** "Mon-Fri", "Mon, Wed, Fri" → [1, 2, 3, 4, 5], [1, 3, 5]. 1 = Monday. */
export function readDays(text: string): Read<number[]> {
  const wrong = bad(`“${text}” is not clear. Write the days like Mon-Fri, or Mon, Wed, Fri.`);
  const plain = text.toLowerCase().replace(/\s*(–|—|-|\bto\b|\btill\b)\s*/g, '-').replace(/\band\b|&|\+|\/|;/g, ',').replace(/\./g, '');
  const days = new Set<number>();
  for (const part of plain.split(/[,\s]+/).filter(Boolean)) {
    const ends = part.split('-').map((word) => dayOf(word));
    if (ends.length > 2 || ends.some((day) => day < 0) || (ends.length === 2 && ends[1] <= ends[0])) return wrong;
    for (let day = ends[0]; day <= (ends[1] ?? ends[0]); day += 1) days.add(day + 1);
  }
  return days.size ? { value: [...days].sort() } : wrong;
}

export function daysWords(days: number[]): string {
  const short = (day: number) => DAY_NAMES[day - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase());
  const run = days.length > 2 && days[days.length - 1] - days[0] === days.length - 1;
  return run ? `${short(days[0])}–${short(days[days.length - 1])}` : days.map(short).join(', ');
}

export function readYesNo(text: string): Read<boolean> {
  if (/^(y|yes|true|1|ac|with ac)$/i.test(text)) return { value: true };
  if (/^(n|no|false|0|none|-|non[- ]?ac|without ac)$/i.test(text)) return { value: false };
  return bad(`“${text}” should be yes or no.`);
}

/** The same day of the month, `months` later. The 31st becomes the last day of a shorter month. */
export function monthsLater(iso: string, months: number): string {
  const total = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + months;
  const first = `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
  const next = `${Math.floor((total + 1) / 12)}-${pad(((total + 1) % 12) + 1)}-01`;
  return `${first.slice(0, 8)}${pad(Math.min(Number(iso.slice(8)), Number(addDays(next, -1).slice(8))))}`;
}

/* ---------- close names ---------- */

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The saved name someone probably meant, to suggest and never to use by itself. */
export function closest(text: string, names: string[]): string | null {
  const wanted = key(text);
  if (!wanted) return null;
  const scored = names
    .map((name) => {
      const other = key(name);
      const inside = Math.min(wanted.length, other.length) >= 3 && (other.includes(wanted) || wanted.includes(other));
      return { name, score: inside ? 0.5 : distance(wanted, other) / Math.max(wanted.length, other.length) };
    })
    .sort((a, b) => a.score - b.score);
  return scored[0] && scored[0].score <= 0.5 ? scored[0].name : null;
}
