import { normalizeCnic, RELATIONS } from '@/lib/cnic';
import { addDays } from '@/lib/date/pakistan';
import { formatPkr } from '@/lib/money';
import { campusForRoute } from '@/lib/onboarding/campus-choice';
import { formatPkPhone, isPkMobile, normalizePkPhone } from '@/lib/phone';
import { formatTime12 } from '@/lib/time-options';
import { isPlaceholderEmail, placeholderEmail, shownEmail } from './email';
import { findHeader, LISTS, listOf, MAX_CELL, MAX_ROWS, type ListKey, type Lists } from './lists';
import { closest, dateWords, daysWords, key, monthsLater, readDate, readDays, readNumber, readTime, readYesNo, saysNone, type Grid, type Read } from './parse';

/**
 * Compares the pasted lists with what is saved and says what would happen.
 * Pure: the server runs it for the preview and again just before saving.
 *
 *  - Wrong: must be fixed; nothing is saved while there is one.
 *  - A question: a time, fee, seat count or date nobody has given. Never
 *    filled in here. That row, and whatever needs it, waits; the rest can go.
 *  - An empty cell never erases what is saved, and an import never deletes.
 */

export type Leg = 'morning' | 'evening';
export type World = {
  today: string;
  /** Bookings for tomorrow have closed for today. */
  tomorrowClosed: boolean;
  areas: { id: string; name: string }[];
  sectors: { id: string; name: string }[];
  universities: { id: string; name: string; price: number | null; sectorId: string | null }[];
  groups: { id: string; university: string; active: boolean }[];
  homeRoutes: { id: string; name: string; areaId: string | null; active: boolean }[];
  stops: { id: string; name: string; homeRouteId: string; position: number | null; minutes: number | null; active: boolean }[];
  links: { homeRouteId: string; sectorId: string; minutes: number }[];
  shifts: { id: string; sectorId: string; leg: Leg; name: string; time: string; weekdays: number[] | null; active: boolean; extra: number }[];
  gateTimes: { shiftId: string; time: string }[];
  runs: { id: string; homeRouteId: string; shiftId: string; off: boolean }[];
  vans: { id: string; number: string; type: string; seats: number; homeRouteId: string | null; sectorId: string | null; status: string | null }[];
  drivers: { id: string; name: string; phone: string | null; email: string; cnic: string | null; vanId: string | null; licence: string | null; active: boolean }[];
  riders: SavedRider[];
  bookings: { studentId: string; startsOn: string; endsOn: string; days: Record<string, { morning_run_id?: string | null; evening_run_id?: string | null }> }[];
  semesters: { university: string; startsOn: string; endsOn: string }[];
};
export type SavedRider = {
  id: string; name: string | null; phone: string | null; email: string; status: string | null; gender: string | null; universityId: string | null; stopId: string | null; kind: string | null; ac: boolean;
  feeStart: string | null; feeDue: string | null; guardian: string | null; relation: string | null; guardianPhone: string | null;
};

export type Spot = { list: ListKey; /** As counted in the sheet; the column names are row 1. */ row: number | null; column: string | null };
export type Problem = Spot & { text: string; value: string; /** Who or what the row is about. */ who: string; /** Other rows with the very same trouble. */ also: number[]; /** One new value would put all of those rows right. */ together: boolean };
export type Question = Spot & { text: string; value: string; who: string; /** Other rows that can't be saved until this is answered. */ waits: number };
export type Change = { list: ListKey; row: number | null; kind: 'new' | 'change' | 'same'; title: string; detail: string[] };
export type Tomorrow = { date: string; closed: boolean; riders: number; rows: { route: string; shift: string; leg: Leg; riders: number; seats: number }[] };
export type Counts = Record<ListKey, { rows: number; new: number; change: number; same: number; waiting: number }>;
export type Preview = { problems: Problem[]; questions: Question[]; changes: Change[]; notes: string[]; counts: Counts; tomorrow: Tomorrow; ready: boolean };

export type Payload = {
  sectors: { id: string; name: string }[];
  universities: { id: string; name: string; price: number; sector_id: string; is_new: boolean }[];
  home_routes: { id: string; name: string; area_id: string | null; is_new: boolean }[];
  stops: { id: string; home_route_id: string; name: string; position: number; minutes: number; is_new: boolean }[];
  links: { home_route_id: string; sector_id: string; minutes: number }[];
  shifts: { id: string; sector_id: string; leg: Leg; name: string; time: string; weekdays: number[] | null; active: boolean; is_new: boolean }[];
  vans: { id: string; number: string; type: string; seats: number; home_route_id: string | null; sector_id: string | null; is_new: boolean }[];
  drivers: { id: string; name: string; phone: string; email: string; cnic: string | null; van_id: string | null; licence: string | null; is_new: boolean }[];
  riders: {
    id: string; name: string; phone: string; email: string; gender: string | null; route_id: string; stop_id: string; institution: string; group_id: string | null; kind: string; ac: boolean;
    fee_start: string | null; fee_due: string | null; guardian: string | null; relation: string | null; guardian_phone: string | null; is_new: boolean;
  }[];
  rides: { student_id: string; name: string; kind: 'month' | 'semester'; from: string; days: Record<string, { route: string; arrival: string; departure: string }> }[];
};
export type EmailChange = { id: string; from: string; to: string };
export type ImportPlan = { preview: Preview; payload: Payload; emails: EmailChange[] };

const WEEK = [1, 2, 3, 4];
const TYPES: [string, RegExp][] = [['coaster', /coaster/i], ['hiace', /hi-?\s?ace/i], ['bus', /\bbus\b/i], ['van', /\bvan\b/i], ['other', /^other$/i]];
const typeWord = (type: string) => type.replace(/^./, (c) => c.toUpperCase());
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;
const LEG_WORD: Record<Leg, string> = { morning: 'arrival', evening: 'departure' };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const covers = (weekdays: number[] | null, day: number) => !weekdays?.length || weekdays.includes(day);
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Something a later list can point at. */
type Entry = { id: string; name: string; /** What has to be answered before it can be saved. */ waitsFor: Question | null; /** Its own row is wrong: no second complaint. */ broken: boolean };
type University = Entry & { sector: Entry | null; price: number | null };
type Stop = Entry & { position: number };
type HomeRoute = Entry & { stops: Stop[]; /** By sector id. */ links: Map<string, { minutes: number; waitsFor: Question | null; broken: boolean }>; asksSector: Question | null };
type ShiftName = Entry & { sectorId: string; leg: Leg; /** Weekday → the shift that runs, or the question about it. */ days: Map<number, { id: string; time: string } | Question> };
type Van = Entry & { seats: number; routeId: string | null };

export function planImport(lists: Lists, world: World, { owner, newId }: { owner: boolean; newId: () => string }): ImportPlan {
  const problems: Problem[] = [];
  const questions: Question[] = [];
  const changes: Change[] = [];
  const notes: string[] = [];
  const payload: Payload = { sectors: [], universities: [], home_routes: [], stops: [], links: [], shifts: [], vans: [], drivers: [], riders: [], rides: [] };
  const emails: EmailChange[] = [];
  const counts = Object.fromEntries(LISTS.map((list) => [list.key, { rows: 0, new: 0, change: 0, same: 0, waiting: 0 }])) as Counts;
  const tomorrow = addDays(world.today, 1);

  /* ---------- reading rows ---------- */

  class Row {
    constructor(readonly list: ListKey, readonly number: number, private readonly cells: Record<string, string>) {}
    who = '';
    failed = false;
    get(column: string) {
      return this.cells[column] ?? '';
    }
    /** `same`: rows with the same key are one line, however many there are. */
    wrong(column: string | null, text: string, same?: string, together = false) {
      this.failed = true;
      const id = same ? `${this.list}:${same}` : '';
      const twin = id ? grouped.get(id) : undefined;
      if (twin) {
        twin.also.push(this.number);
        return;
      }
      const problem: Problem = { list: this.list, row: this.number, column, text, value: column ? this.get(column) : '', who: this.who, also: [], together };
      problems.push(problem);
      if (id) grouped.set(id, problem);
    }
    ask(column: string, text: string): Question {
      const question: Question = { list: this.list, row: this.number, column, text, value: this.get(column), who: this.who, waits: 0 };
      questions.push(question);
      return question;
    }
    /** Reads a filled cell; an unreadable one is a problem. */
    read<T>(column: string, reader: (text: string) => Read<T>): T | null {
      const text = this.get(column);
      if (!text) return null;
      const result = reader(text);
      if (result.problem === undefined) return result.value;
      this.wrong(column, result.problem);
      return null;
    }
  }
  const grouped = new Map<string, Problem>();

  const rowsOf = (name: ListKey): Row[] => {
    const list = listOf(name);
    const grid: Grid = lists[name] ?? [];
    if (!grid.some((row) => row.some(Boolean))) return [];
    const whole = (text: string, row: number | null = null) => problems.push({ list: name, row, column: null, text, value: '', who: '', also: [], together: false });
    // The column names may sit under a title or two.
    const { index: best, header } = findHeader(list, grid);
    if (!header.found) {
      whole(`The first row should be the column names: ${list.columns.filter((column) => column.must).map((column) => column.name).join(', ')} and so on. Copy that row too, or start from the blank file.`);
      return [];
    }
    if (header.missing.length) {
      whole(`${header.missing.length === 1 ? 'A column is' : 'Columns are'} missing: ${header.missing.join(', ')}.`, best + 1);
      return [];
    }
    if (header.twice.length) whole(`The column “${header.twice[0]}” is there twice. Keep one.`, best + 1);
    if (header.unused.length) notes.push(`${list.title}: not used, ${header.unused.map((column) => `“${column}”`).join(', ')}.`);
    const rows = grid.flatMap((cells, index) => {
      if (index <= best || cells.every((cell) => !cell)) return [];
      return [new Row(name, index + 1, Object.fromEntries(Object.entries(header.at).map(([column, at]) => [column, cells[at] ?? ''])))];
    });
    if (rows.length > MAX_ROWS) {
      whole(`There are ${rows.length} rows. Save up to ${MAX_ROWS} at a time.`);
      return [];
    }
    for (const row of rows) for (const column of list.columns) if (row.get(column.key).length > MAX_CELL) row.wrong(column.key, `${column.name} is too long.`);
    counts[name].rows = rows.length;
    if (!rows.length) notes.push(`${list.title}: only the column names are there, no rows yet.`);
    return rows;
  };

  const note = (list: ListKey, row: number | null, kind: Change['kind'], title: string, detail: string[] = []) => {
    counts[list][kind] += 1;
    changes.push({ list, row, kind, title, detail });
  };
  const waiting = (list: ListKey, ...reasons: (Question | null | undefined)[]) => {
    counts[list].waiting += 1;
    for (const question of new Set(reasons)) if (question) question.waits += 1;
  };
  const was = (what: string, from: string | null | undefined, to: string) => (from ? `${what}: ${from} → ${to}` : `${what}: ${to}`);
  const guess = (text: string, names: string[]) => {
    const near = closest(text, names);
    return near ? ` Did you mean “${near}”?` : '';
  };

  /* ---------- sectors and universities ---------- */

  const sectors = new Map<string, Entry>(world.sectors.map((sector) => [key(sector.name), { id: sector.id, name: sector.name.trim(), waitsFor: null, broken: false }]));
  const findSector = (row: Row, column: string): Entry | null => {
    const text = row.get(column);
    const found = sectors.get(key(text));
    if (!found && !sectors.size) row.wrong(column, 'There are no sectors yet. Paste the Universities list too.', 'none:sector');
    else if (!found) row.wrong(column, `The sector “${text}” isn’t on the Universities list or saved.${guess(text, [...sectors.values()].map((item) => item.name))}`, `sector:${key(text)}`, true);
    return found ?? null;
  };

  const universities: University[] = world.universities.map((item) => ({
    id: item.id, name: item.name.trim(), waitsFor: null, broken: false, price: item.price,
    sector: [...sectors.values()].find((sector) => sector.id === item.sectorId) ?? null,
  }));
  /** The one university a name fits: exactly, or as the start of a longer saved name ("NUST"). */
  const matchUniversity = (text: string): { one: University | null; many: University[] } => {
    const exact = universities.find((item) => key(item.name) === key(text));
    if (exact) return { one: exact, many: [] };
    const wanted = words(text);
    const many = wanted.length ? universities.filter((item) => wanted.every((word) => words(item.name).includes(word))) : [];
    return { one: many.length === 1 ? many[0] : null, many };
  };
  const readAs = new Set<string>();
  const seenAs = (text: string, name: string) => {
    if (key(text) === key(name) || readAs.has(key(text))) return;
    readAs.add(key(text));
    notes.push(`“${text}” is read as “${name}”.`);
  };

  const listed = new Map<string, number>();
  for (const row of rowsOf('universities')) {
    const name = (row.who = row.get('name'));
    if (!name) {
      row.wrong('name', 'The university’s name is missing.');
      continue;
    }
    const { one: saved, many } = matchUniversity(name);
    if (!saved && many.length) {
      row.wrong('name', `“${name}” fits ${many.map((item) => `“${item.name}”`).join(' and ')}. Write the full name.`);
      continue;
    }
    if (saved) seenAs(name, saved.name);
    if (!saved && (name.length < 2 || name.length > 80)) row.wrong('name', 'Keep the name between 2 and 80 letters.');
    const twin = listed.get(key(saved?.name ?? name));
    if (twin) {
      row.wrong('name', `“${name}” is already on row ${twin}.`);
      continue;
    }
    listed.set(key(saved?.name ?? name), row.number);

    const entry: University = saved ?? { id: newId(), name, waitsFor: null, broken: false, price: null, sector: null };
    if (!saved) universities.push(entry);
    const before = { sector: entry.sector, price: entry.price };
    const isNew = !saved;

    const sectorText = row.get('sector');
    if (sectorText) {
      if (sectorText.length > 24) row.wrong('sector', 'Keep the sector’s name under 25 letters.');
      else {
        let sector = sectors.get(key(sectorText));
        if (!sector) {
          sector = { id: newId(), name: sectorText, waitsFor: null, broken: false };
          sectors.set(key(sectorText), sector);
          payload.sectors.push({ id: sector.id, name: sector.name });
          changes.push({ list: 'universities', row: row.number, kind: 'new', title: `Sector ${sector.name}`, detail: [] });
        }
        entry.sector = sector;
      }
    } else if (!entry.sector) entry.waitsFor = row.ask('sector', `Which sector is ${entry.name} in?`);

    const fee = row.read('fee', (text) => readNumber(text, 100, 200000, 'The monthly fee'));
    if (fee !== null) {
      if (!isNew && !owner && before.price !== null && fee !== before.price) row.wrong('fee', `Only the owner can change a saved fee. ${entry.name} is ${formatPkr(before.price)} now.`);
      entry.price = fee;
    } else if (!row.get('fee') && entry.price === null) entry.waitsFor = row.ask('fee', `What is the monthly fee for ${entry.name}?`);

    entry.broken = row.failed;
    if (row.failed) continue;
    if (entry.waitsFor) {
      waiting('universities');
      continue;
    }
    const detail = [
      ...(entry.sector !== before.sector ? [was('Sector', before.sector?.name, entry.sector!.name)] : []),
      ...(entry.price !== before.price ? [was('Monthly fee', before.price === null ? null : formatPkr(before.price), formatPkr(entry.price!))] : []),
    ];
    if (isNew || detail.length) payload.universities.push({ id: entry.id, name: entry.name, price: entry.price!, sector_id: entry.sector!.id, is_new: isNew });
    note('universities', row.number, isNew ? 'new' : detail.length ? 'change' : 'same', entry.name, detail);
  }

  /* ---------- home routes ---------- */

  const homeRoutes = new Map<string, HomeRoute>(world.homeRoutes.map((route) => [key(route.name), {
    id: route.id, name: route.name.trim(), waitsFor: null, broken: false, asksSector: null,
    stops: world.stops.filter((stop) => stop.homeRouteId === route.id && stop.active).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((stop) => ({ id: stop.id, name: stop.name.trim(), position: stop.position ?? 0, waitsFor: null, broken: false })),
    links: new Map(world.links.filter((link) => link.homeRouteId === route.id).map((link) => [link.sectorId, { minutes: link.minutes, waitsFor: null, broken: false }])),
  }]));
  const findRoute = (row: Row): HomeRoute | null => {
    const text = row.get('route');
    const found = homeRoutes.get(key(text));
    if (!found && !homeRoutes.size) row.wrong('route', 'There are no home routes yet. Paste the Home routes list too.', 'none:route');
    else if (!found) row.wrong('route', `“${text}” isn’t on the Home routes list or saved.${guess(text, [...homeRoutes.values()].map((item) => item.name))}`, `route:${key(text)}`, true);
    return found ?? null;
  };

  const byRoute = new Map<string, { name: string; rows: Row[] }>();
  let above = '';
  const filled: number[] = [];
  for (const row of rowsOf('routes')) {
    const written = row.get('route');
    const name = written || above;
    if (!name) {
      row.wrong('route', 'The home route’s name is missing.');
      continue;
    }
    if (!written) filled.push(row.number);
    above = name;
    const group = byRoute.get(key(name)) ?? { name, rows: [] };
    group.rows.push(row);
    byRoute.set(key(name), group);
  }
  if (filled.length) notes.push(`Home routes: ${plural(filled.length, 'row')} without a route name ${filled.length === 1 ? 'was' : 'were'} read as the route above (first one: row ${filled[0]}).`);

  for (const [id, { name, rows }] of byRoute) {
    const saved = world.homeRoutes.find((route) => key(route.name) === id) ?? null;
    const first = rows[0];
    rows.forEach((row) => (row.who = [name, row.get('stop')].filter(Boolean).join(' · ')));
    const route: HomeRoute = homeRoutes.get(id) ?? { id: newId(), name, waitsFor: null, broken: false, stops: [], links: new Map(), asksSector: null };
    homeRoutes.set(id, route);
    if (!saved && name.length > 30) first.wrong('route', 'Keep the home route’s name under 31 letters.');
    if (saved && !saved.active) first.wrong('route', `${route.name} is switched off. Switch it on under Setup › Routes & shifts first.`);

    let areaId = saved?.areaId ?? null;
    const areaRow = rows.find((row) => row.get('area'));
    if (areaRow) {
      const text = areaRow.get('area');
      const area = world.areas.find((item) => key(item.name) === key(text));
      if (!area) areaRow.wrong('area', `“${text}” isn’t one of the sign-up areas.${guess(text, world.areas.map((item) => item.name))} You can also leave it empty.`);
      else areaId = area.id;
      const other = rows.find((row) => row.get('area') && key(row.get('area')) !== key(text));
      if (other) other.wrong('area', `${route.name} has another area on row ${areaRow.number}.`);
    }

    const savedStops = world.stops.filter((stop) => stop.homeRouteId === route.id);
    const stopRows = rows.filter((row) => row.get('stop'));
    const stopChanges: { row: Row; kind: Change['kind']; title: string; detail: string[] }[] = [];
    if (stopRows.length) {
      const stops: Stop[] = [];
      let last = -1;
      stopRows.forEach((row, index) => {
        const stopName = row.get('stop');
        const old = savedStops.find((stop) => key(stop.name) === key(stopName)) ?? null;
        const entry: Stop = { id: old?.id ?? newId(), name: old?.name.trim() ?? stopName, position: index + 1, waitsFor: null, broken: false };
        const twin = stops.find((stop) => key(stop.name) === key(stopName));
        if (twin) row.wrong('stop', `“${stopName}” is on ${route.name} twice.`);
        if (stopName.length > 80) row.wrong('stop', 'Keep the stop’s name under 81 letters.');
        let minutes = row.read('minutes', (text) => readNumber(text, 0, 240, 'The minutes from the first stop'));
        if (index === 0) {
          if (minutes) row.wrong('minutes', 'This is the first stop, so its minutes are 0. Check that the stops are in road order.');
          minutes = 0;
        } else if (minutes === null && !row.get('minutes')) {
          minutes = old?.active ? old.minutes : null;
          if (minutes === null && !row.failed) entry.waitsFor = row.ask('minutes', `How many minutes after ${stopRows[0].get('stop')} does the van reach ${stopName}?`);
        }
        if (minutes !== null) {
          if (index > 0 && !row.failed && minutes <= last) row.wrong('minutes', `${stopName} comes after a stop at ${last} minutes, so its minutes must be more. Check the road order.`);
          last = Math.max(last, minutes);
        }
        entry.broken = row.failed;
        stops.push(entry);
        if (row.failed || minutes === null) return;
        const detail = old ? [
          ...(!old.active ? ['Shown again'] : []),
          ...(old.minutes !== minutes ? [was('Minutes from the first stop', old.minutes === null ? null : String(old.minutes), String(minutes))] : []),
          ...(old.active && old.position !== index + 1 ? [`Place on the route: ${old.position ?? 'not set'} → ${index + 1}`] : []),
        ] : [`${index + 1}${index === 0 ? ', the first stop' : `, ${minutes} minutes after the first`}`];
        stopChanges.push({ row, kind: old ? (detail.length ? 'change' : 'same') : 'new', title: `${route.name} · ${entry.name}`, detail });
        if (!old || detail.length) payload.stops.push({ id: entry.id, home_route_id: route.id, name: entry.name, position: index + 1, minutes, is_new: !old });
      });
      for (const old of savedStops.filter((stop) => stop.active && !stops.some((entry) => entry.id === stop.id))) {
        first.wrong('stop', `${route.name} already has the stop “${old.name.trim()}”, but your list doesn’t. Add it in its place, or remove or rename it under Setup › Routes & shifts first.`);
      }
      route.stops = stops;
    } else if (!saved) first.wrong('stop', `${route.name} has no stops yet.`);

    const farthest = Math.max(0, ...stopRows.flatMap((row) => { const read = row.get('minutes') ? readNumber(row.get('minutes'), 0, 240, '') : null; return read?.value !== undefined ? [read.value] : []; }));
    const linkDetail: string[] = [];
    const inFile = new Map<string, number>();
    for (const row of rows) {
      const text = row.get('sector');
      if (!text) {
        if (row.get('trip')) row.wrong('sector', 'There are minutes to a sector, but no sector.');
        continue;
      }
      const sector = findSector(row, 'sector');
      if (!sector) continue;
      const old = world.links.find((link) => link.homeRouteId === route.id && link.sectorId === sector.id);
      const trip = row.read('trip', (value) => readNumber(value, 5, 300, 'The minutes to the sector'));
      const before = route.links.get(sector.id);
      if (inFile.has(sector.id)) {
        // The sector copied down every row is fine, as long as the minutes agree.
        if (trip !== null && before && !before.waitsFor && trip !== before.minutes) row.wrong('trip', `${route.name} to ${sector.name} is ${before.minutes} minutes on row ${inFile.get(sector.id)}.`);
        if (trip === null || !before?.waitsFor) continue;
        questions.splice(questions.indexOf(before.waitsFor), 1);
      }
      inFile.set(sector.id, row.number);
      const minutes = trip ?? old?.minutes ?? null;
      if (minutes === null) {
        route.links.set(sector.id, { minutes: 0, broken: row.failed, waitsFor: row.failed ? null : row.ask('trip', `How many minutes does ${route.name} take from its first stop to ${sector.name}?`) });
        continue;
      }
      if (minutes <= farthest) row.wrong('trip', `The trip to ${sector.name} must be longer than the ${farthest} minutes to the last stop.`);
      route.links.set(sector.id, { minutes, broken: row.failed, waitsFor: null });
      if (row.failed || old?.minutes === minutes) continue;
      payload.links.push({ home_route_id: route.id, sector_id: sector.id, minutes });
      linkDetail.push(was(`To ${sector.name}`, old ? `${old.minutes} minutes` : null, `${minutes} minutes`));
    }
    if (!route.links.size && !rows.some((row) => row.get('sector'))) route.asksSector = first.ask('sector', `Which sectors does ${route.name} go to, and how many minutes does each trip take?`);

    route.broken = rows.some((row) => row.failed && !row.get('stop')) || first.failed;
    const areaChanged = areaId !== (saved?.areaId ?? null);
    if (!saved || areaChanged) payload.home_routes.push({ id: route.id, name: route.name, area_id: areaId, is_new: !saved });
    for (const item of stopChanges) note('routes', item.row.number, item.kind, item.title, item.detail);
    counts.routes.waiting += route.stops.filter((stop) => stop.waitsFor).length;
    const detail = [...(areaChanged ? [was('Home area', world.areas.find((area) => area.id === saved?.areaId)?.name, world.areas.find((area) => area.id === areaId)?.name ?? '')] : []), ...linkDetail];
    if (!saved || detail.length) changes.push({ list: 'routes', row: first.number, kind: saved ? 'change' : 'new', title: `Home route ${route.name}`, detail });
  }

  /* ---------- shifts ---------- */

  const shiftNames = new Map<string, ShiftName>();
  const shiftKey = (sectorId: string, leg: Leg, name: string) => `${sectorId}:${leg}:${key(name)}`;
  for (const shift of world.shifts) {
    if (!shift.active) continue;
    const id = shiftKey(shift.sectorId, shift.leg, shift.name);
    const entry: ShiftName = shiftNames.get(id) ?? { id, name: shift.name.trim(), sectorId: shift.sectorId, leg: shift.leg, waitsFor: null, broken: false, days: new Map() };
    for (let day = 1; day <= 7; day += 1) if (covers(shift.weekdays, day)) entry.days.set(day, { id: shift.id, time: shift.time });
    shiftNames.set(id, entry);
  }
  const shiftRow = new Map<string, number>();
  const checkTwins: { row: Row; entry: ShiftName; sector: string }[] = [];
  for (const row of rowsOf('shifts')) {
    const name = (row.who = row.get('shift'));
    const sectorText = row.get('sector');
    const legText = row.get('leg');
    if (!name) row.wrong('shift', 'The shift’s name is missing.');
    if (name.length > 20) row.wrong('shift', 'Keep the shift’s name under 21 letters.');
    const sector = sectorText ? findSector(row, 'sector') : (row.wrong('sector', 'The sector is missing.'), null);
    const leg: Leg | null = /^(arr|morning|in\b|to (uni|campus)|pick)/i.test(legText) ? 'morning' : /^(dep|return|evening|out\b|home|off|back)/i.test(legText) ? 'evening' : null;
    if (!leg) row.wrong('leg', legText ? `“${legText}” should be Arrival or Departure.` : 'Say whether this is an arrival or a departure.');
    if (!sector || !leg || !name) continue;
    row.who = `${sector.name} · ${name}`;
    const id = shiftKey(sector.id, leg, name);
    if (shiftRow.has(id)) {
      row.wrong('shift', `${sector.name} already has the ${LEG_WORD[leg]} “${name}” on row ${shiftRow.get(id)}.`);
      continue;
    }
    shiftRow.set(id, row.number);

    const known = shiftNames.get(id);
    const days: ShiftName['days'] = new Map();
    const times = new Map<number, string>();
    const savedTime = (day: number) => {
      const slot = known?.days.get(day);
      return slot && 'time' in slot ? slot.time : null;
    };
    const cell = (column: string, which: number[], label: string, optional = false) => {
      const text = row.get(column);
      if (text && !saysNone(text)) {
        const time = row.read(column, (value) => readTime(value, leg));
        if (time) which.forEach((day) => times.set(day, time));
        return;
      }
      if (text) return;
      const kept = which.filter((day) => savedTime(day));
      kept.forEach((day) => times.set(day, savedTime(day)!));
      if (kept.length || optional) return;
      const question = row.ask(column, leg === 'morning'
        ? `What time must students be at the ${sector.name} gates for the ${name} on ${label}? (Or no van?)`
        : `What time does the ${name} leave the ${sector.name} gates on ${label}? (Or no van?)`);
      which.forEach((day) => days.set(day, question));
    };
    cell('week', WEEK, 'Monday to Thursday');
    cell('friday', [5], 'Fridays');
    cell('saturday', [6], 'Saturdays', true);
    if (savedTime(7)) times.set(7, savedTime(7)!);

    const entry: ShiftName = { id, name: known?.name ?? name, sectorId: sector.id, leg, waitsFor: null, broken: false, days };
    shiftNames.set(id, entry);
    if (!row.failed && !times.size && !days.size) row.wrong('week', known ? `This would stop ${name} on every day. Switch it off under Setup › Routes & shifts instead.` : `${name} has no time on any day.`);
    entry.broken = row.failed;
    if (row.failed) continue;
    if (!times.size) {
      entry.waitsFor = [...days.values()][0] as Question;
      waiting('shifts');
      continue;
    }

    // One saved shift for each different time, so a Friday that differs is its own shift.
    const wanted = [...new Set([...times.values()])].map((time) => ({ time, days: [...times].filter(([, value]) => value === time).map(([day]) => day).sort() }))
      .sort((a, b) => b.days.length - a.days.length);
    const free = world.shifts.filter((shift) => shiftKey(shift.sectorId, shift.leg, shift.name) === id).sort((a, b) => Number(b.active) - Number(a.active));
    const detail: string[] = [];
    for (const want of wanted) {
      const overlap = (shift: World['shifts'][number]) => want.days.filter((day) => covers(shift.weekdays, day)).length * 10 + (shift.time === want.time ? 5 : 0) + (shift.active ? 1 : 0);
      const old = free.sort((a, b) => overlap(b) - overlap(a))[0] ?? null;
      if (old) free.splice(free.indexOf(old), 1);
      const shiftId = old?.id ?? newId();
      want.days.forEach((day) => entry.days.set(day, { id: shiftId, time: want.time }));
      const weekdays = want.days.length === 7 ? null : want.days;
      const oldDays = old ? (old.weekdays?.length ? [...old.weekdays].sort() : [1, 2, 3, 4, 5, 6, 7]) : [];
      const line = `${daysWords(want.days)} ${formatTime12(want.time)}`;
      if (old?.active && old.time === want.time && oldDays.join() === want.days.join()) continue;
      detail.push(old?.active ? `${daysWords(oldDays)} ${formatTime12(old.time)} → ${line}` : line);
      payload.shifts.push({ id: shiftId, sector_id: sector.id, leg, name: entry.name, time: want.time, weekdays, active: true, is_new: !old });
      if (leg === 'morning') {
        const earliest = [want.time, ...world.gateTimes.filter((gate) => gate.shiftId === shiftId).map((gate) => gate.time)].sort()[0];
        const at = Number(earliest.slice(0, 2)) * 60 + Number(earliest.slice(3, 5)) - (old?.extra ?? 0);
        const early = [...homeRoutes.values()].find((route) => (route.links.get(sector.id)?.minutes ?? 0) > at);
        if (early) row.wrong('week', `${formatTime12(want.time)} is too early for ${early.name}: its trip takes ${early.links.get(sector.id)!.minutes} minutes.`);
      }
    }
    for (const left of free.filter((shift) => shift.active)) {
      payload.shifts.push({ id: left.id, sector_id: sector.id, leg, name: left.name, time: left.time, weekdays: left.weekdays, active: false, is_new: false });
      detail.push(`${daysWords(left.weekdays ?? [1, 2, 3, 4, 5, 6, 7])} ${formatTime12(left.time)} is now part of the same shift`);
    }
    if (days.size && [...days.values()].some((slot) => 'text' in slot)) counts.shifts.waiting += 1;
    checkTwins.push({ row, entry, sector: sector.name });
    note('shifts', row.number, known ? (detail.length ? 'change' : 'same') : 'new', `${sector.name} · ${entry.name} (${LEG_WORD[leg]})`, detail);
  }
  for (const { row, entry } of checkTwins) {
    const clash = [...shiftNames.values()].find((other) => other !== entry && other.sectorId === entry.sectorId && other.leg === entry.leg && [...entry.days].some(([day, slot]) => {
      const theirs = other.days.get(day);
      return 'time' in slot && theirs && 'time' in theirs && theirs.time === slot.time;
    }));
    if (clash) row.wrong('shift', `“${clash.name}” is at the same time in this sector. Give them different times, or keep one.`);
  }

  /* ---------- vans ---------- */

  const vans = new Map<string, Van>(world.vans.map((van) => [key(van.number), { id: van.id, name: van.number.trim(), waitsFor: null, broken: false, seats: van.seats, routeId: van.homeRouteId }]));
  const vanRow = new Map<string, number>();
  for (const row of rowsOf('vans')) {
    const number = (row.who = row.get('number'));
    if (!number) {
      row.wrong('number', 'The van’s number is missing.');
      continue;
    }
    const id = key(number);
    if (!id || number.length > 20) row.wrong('number', 'Keep the van’s number under 21 letters and digits.');
    if (vanRow.has(id)) {
      row.wrong('number', `${number} is already on row ${vanRow.get(id)}.`);
      continue;
    }
    vanRow.set(id, row.number);
    const old = world.vans.find((van) => key(van.number) === id) ?? null;
    const typeText = row.get('type');
    const known = TYPES.find(([, pattern]) => pattern.test(typeText))?.[0];
    if (typeText && !known) notes.push(`${number}: “${typeText}” is saved as Other.`);
    const type = typeText ? (known ?? 'other') : (old?.type ?? 'other');
    const seats = row.read('seats', (text) => readNumber(text, 1, 100, 'Seats')) ?? old?.seats ?? null;
    const route = row.get('route') ? findRoute(row) : null;
    const sector = row.get('sector') ? findSector(row, 'sector') : null;
    const routeId = route?.id ?? old?.homeRouteId ?? null;
    const sectorId = sector?.id ?? old?.sectorId ?? null;
    const entry: Van = { id: old?.id ?? newId(), name: old?.number.trim() ?? number, waitsFor: null, broken: false, seats: seats ?? 0, routeId };
    vans.set(id, entry);
    if (seats === null && !row.get('seats') && !row.failed) entry.waitsFor = row.ask('seats', `How many students can sit in ${number}?`);
    entry.broken = row.failed;
    if (row.failed) continue;
    if (entry.waitsFor) {
      waiting('vans');
      continue;
    }
    const routeName = (value: string | null) => [...homeRoutes.values()].find((item) => item.id === value)?.name;
    const sectorName = (value: string | null) => [...sectors.values()].find((item) => item.id === value)?.name;
    const detail = [
      ...(type !== old?.type ? [was('Type', old && typeWord(old.type), typeWord(type))] : []),
      ...(seats !== old?.seats ? [was('Seats', old && String(old.seats), String(seats))] : []),
      ...(routeId !== (old?.homeRouteId ?? null) ? [was('Home route', routeName(old?.homeRouteId ?? null), routeName(routeId) ?? '')] : []),
      ...(sectorId !== (old?.sectorId ?? null) ? [was('Sector', sectorName(old?.sectorId ?? null), sectorName(sectorId) ?? '')] : []),
    ];
    if (old?.status === 'maintenance' || old?.status === 'retired') notes.push(`${entry.name} is marked ${old.status === 'retired' ? 'retired' : 'in maintenance'}, so the board won’t use it.`);
    if (!old || detail.length) payload.vans.push({ id: entry.id, number: entry.name, type, seats: seats!, home_route_id: routeId, sector_id: sectorId, is_new: !old });
    note('vans', row.number, old ? (detail.length ? 'change' : 'same') : 'new', entry.name, detail);
  }

  /* ---------- people ---------- */

  const emailRow = new Map<string, string>();
  const digits = (phone: string | null | undefined) => normalizePkPhone(phone) ?? '';
  const readPhone = (row: Row, column: string): string | null => {
    const text = row.get(column);
    if (!text) return null;
    if (isPkMobile(text)) return `+${normalizePkPhone(text)}`;
    row.wrong(column, `“${text}” is not a mobile number. It should have 11 digits, like 0300 0000000.`);
    return null;
  };
  const readEmail = (row: Row): string => {
    const text = row.get('email').toLowerCase();
    if (!text || saysNone(text)) return '';
    if (!EMAIL.test(text) || isPlaceholderEmail(text)) {
      row.wrong('email', `“${row.get('email')}” is not an email address.`);
      return '';
    }
    const other = emailRow.get(text);
    if (other) row.wrong('email', `${text} is also on ${other}. Everyone needs their own.`);
    else emailRow.set(text, `row ${row.number} of ${listOf(row.list).title}`);
    return text;
  };
  /** Keeps a saved sign-in email; fills in one that was missing. */
  const settleEmail = (row: Row, given: string, saved: { id: string; email: string } | null, id: string): string => {
    if (!saved) return given || placeholderEmail(id);
    if (!given || given === saved.email.toLowerCase()) return saved.email;
    if (!isPlaceholderEmail(saved.email)) {
      row.wrong('email', `They already sign in with ${saved.email}. Use that one, or check that this is the same person.`);
      return saved.email;
    }
    emails.push({ id, from: saved.email, to: given });
    return given;
  };

  const datesSaid = new Set<ListKey>();
  /** Excel can be set to write the month first, and 5/1 reads both ways: say how it was read. */
  const readDay = (row: Row, column: string): string | null => {
    const date = row.read(column, readDate);
    const parts = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d+$/.exec(row.get(column));
    if (date && parts && Number(parts[1]) <= 12 && Number(parts[1]) !== Number(parts[2]) && !datesSaid.has(row.list)) {
      datesSaid.add(row.list);
      notes.push(`${listOf(row.list).title}: dates are read day first, so “${row.get(column)}” is ${dateWords(date)} (row ${row.number}).`);
    }
    return date;
  };

  const drivenBy = new Map<string, { driverId: string; row: number }>();
  const phoneRow = new Map<string, number>();
  const driverVan = new Map(world.drivers.map((driver) => [driver.id, driver.vanId]));
  const driverRows = rowsOf('drivers');
  const updatedDrivers = new Map<string, Payload['drivers'][number]>();
  for (const row of driverRows) {
    const name = (row.who = row.get('name'));
    if (!name) row.wrong('name', 'The driver’s name is missing.');
    const phone = readPhone(row, 'phone');
    if (!row.get('phone')) row.wrong('phone', 'The phone number is missing. Drivers are recognised by it.');
    const email = readEmail(row);
    if (phone && phoneRow.has(phone)) row.wrong('phone', `Row ${phoneRow.get(phone)} has the same phone number.`);
    if (phone && !phoneRow.has(phone)) phoneRow.set(phone, row.number);
    const byPhone = phone ? (world.drivers.find((driver) => digits(driver.phone) === digits(phone)) ?? null) : null;
    const byEmail = email ? (world.drivers.find((driver) => driver.email.toLowerCase() === email) ?? null) : null;
    if (byPhone && byEmail && byPhone.id !== byEmail.id) row.wrong('email', `This email belongs to ${byEmail.name}, but the phone number belongs to ${byPhone.name}.`);
    if (email && world.riders.some((rider) => rider.email.toLowerCase() === email)) row.wrong('email', `${email} is already a rider’s account. Use another email for the driver.`);
    const old = byPhone ?? byEmail;
    if (old && !old.active) row.wrong('name', `${old.name}’s driver account is switched off. Switch it on under Drivers & vans first.`);
    const cnic = row.read('cnic', (text) => (normalizeCnic(text) ? { value: normalizeCnic(text)! } : { problem: 'A CNIC number has 13 digits.' })) ?? old?.cnic ?? null;
    const licence = readDay(row, 'licence') ?? old?.licence ?? null;
    let van: Van | null = null;
    const vanText = row.get('van');
    if (vanText && !saysNone(vanText)) {
      van = vans.get(key(vanText)) ?? null;
      if (!van && !vans.size) row.wrong('van', 'There are no vans yet. Paste the Vans list too.', 'none:van');
      else if (!van) row.wrong('van', `“${vanText}” isn’t on the Vans list or saved.${guess(vanText, [...vans.values()].map((item) => item.name))}`);
      else if (drivenBy.has(van.id)) row.wrong('van', `Row ${drivenBy.get(van.id)!.row} already drives ${van.name}. One usual driver for each van; leave it empty for the other.`);
    }
    const id = old?.id ?? newId();
    const finalEmail = settleEmail(row, email, old, id);
    if (van && !row.failed) drivenBy.set(van.id, { driverId: id, row: row.number });
    if (row.failed || van?.broken) continue;
    if (van?.waitsFor) {
      waiting('drivers', van.waitsFor);
      drivenBy.delete(van.id);
      continue;
    }
    const vanId = van?.id ?? old?.vanId ?? null;
    const vanName = (value: string | null) => [...vans.values()].find((item) => item.id === value)?.name;
    const detail = [
      ...(old && old.name.trim() !== name ? [was('Name', old.name, name)] : []),
      ...(digits(old?.phone) !== digits(phone) ? [was('Phone', old && formatPkPhone(old.phone), formatPkPhone(phone))] : []),
      ...(finalEmail !== old?.email ? [isPlaceholderEmail(finalEmail) ? 'No email yet, so no sign-in' : was('Email', old && shownEmail(old.email), finalEmail)] : []),
      ...(vanId !== (old?.vanId ?? null) ? [was('Van', vanName(old?.vanId ?? null), vanName(vanId) ?? '')] : []),
      ...(licence !== (old?.licence ?? null) ? [was('Licence expires', old?.licence && dateWords(old.licence), dateWords(licence!))] : []),
      ...(cnic !== (old?.cnic ?? null) ? ['CNIC number'] : []),
    ];
    if (licence && licence <= world.today) notes.push(`${name}’s licence expired on ${dateWords(licence)}.`);
    driverVan.set(id, vanId);
    if (!old || detail.length) {
      const saved = { id, name, phone: phone!, email: finalEmail, cnic, van_id: vanId, licence, is_new: !old };
      updatedDrivers.set(id, saved);
      payload.drivers.push(saved);
    }
    note('drivers', row.number, old ? (detail.length ? 'change' : 'same') : 'new', name, detail);
  }
  // A van that moved to another driver leaves the one who had it.
  for (const [vanId, { driverId, row }] of drivenBy) {
    for (const other of world.drivers.filter((driver) => driver.id !== driverId && driverVan.get(driver.id) === vanId)) {
      driverVan.set(other.id, null);
      const saved = updatedDrivers.get(other.id);
      if (saved) saved.van_id = null;
      else payload.drivers.push({ id: other.id, name: other.name, phone: other.phone ?? '', email: other.email, cnic: other.cnic, van_id: null, licence: other.licence, is_new: false });
      const van = [...vans.values()].find((item) => item.id === vanId)!.name;
      changes.push({ list: 'drivers', row, kind: 'change', title: other.name, detail: [`Van: ${van} → none, because the driver on row ${row} has it now`] });
    }
  }

  /* ---------- riders ---------- */

  const groupNames = [...new Set(world.groups.map((group) => group.university))];
  const institutionOf = (university: University) => {
    const saved = world.universities.some((item) => item.id === university.id);
    if (!saved) return university.name;
    return groupNames.find((name) => key(name) === key(university.name)) ?? (campusForRoute({ id: university.id, name: university.name }, groupNames) || university.name);
  };
  const groupOf = (institution: string) => {
    const mine = world.groups.filter((group) => group.active && group.university === institution);
    return mine.length === 1 ? mine[0].id : null;
  };
  /** A shift by its name, its number ("1", "1st") or its time, when only one fits. */
  const findShift = (row: Row, column: string, sector: Entry, leg: Leg): ShiftName | null => {
    const text = row.get(column);
    const mine = [...shiftNames.values()].filter((item) => item.sectorId === sector.id && item.leg === leg);
    const exact = mine.find((item) => key(item.name) === key(text));
    if (exact) return exact;
    const number = /^(\d+)(st|nd|rd|th)?$/i.exec(text.trim())?.[1];
    const byNumber = number ? mine.filter((item) => /\d+/.exec(item.name)?.[0] === number) : [];
    if (byNumber.length === 1) return byNumber[0];
    const time = readTime(text, leg).value;
    const byTime = time ? mine.filter((item) => [...item.days.values()].some((slot) => 'time' in slot && slot.time === time)) : [];
    if (byTime.length === 1) return byTime[0];
    row.wrong(column, mine.length
      ? `${sector.name} has no ${LEG_WORD[leg]} called “${text}”. It has: ${mine.map((item) => item.name).join(', ')}.`
      : `${sector.name} has no ${LEG_WORD[leg]} times yet. Add them to the Shift times list.`, `${column}:${sector.id}:${key(text)}`, true);
    return null;
  };

  const people = new Map<string, Row[]>();
  for (const row of rowsOf('riders')) {
    row.who = row.get('name');
    const phone = readPhone(row, 'phone');
    if (!row.get('phone')) row.wrong('phone', 'The phone number is missing. Riders are recognised by it.');
    if (phone) people.set(phone, [...(people.get(phone) ?? []), row]);
  }

  type Slot = { route: HomeRoute; arrival: string; departure: string };
  const seatsNeeded = new Map<string, { route: HomeRoute; shift: string; leg: Leg; days: Map<number, number> }>();
  let noEmail = 0, noGuardian = 0, noGender = 0, partly = 0;
  const booked = { month: 0, semester: new Set<string>() };
  const loadedRiders = new Set<string>();

  for (const [phone, rows] of people) {
    const row = rows[0];
    const name = row.get('name');
    if (!name) row.wrong('name', 'The rider’s name is missing.');
    for (const extra of rows.slice(1)) {
      if (extra.get('name') && key(extra.get('name')) !== key(name)) {
        extra.wrong('phone', `Row ${row.number} (${name}) has the same phone number. Each rider needs their own.`);
        continue;
      }
      extra.who = name;
      const differs = listOf('riders').columns.find((column) => !['name', 'phone', 'days', 'arrival', 'departure'].includes(column.key) && extra.get(column.key) && key(extra.get(column.key)) !== key(row.get(column.key)));
      if (differs) extra.wrong(differs.key, `${differs.name} is different on row ${row.number}. Only the days and shifts may differ.`);
    }

    const email = readEmail(row);
    const samePhone = world.riders.filter((rider) => digits(rider.phone) === digits(phone));
    const byPhone = samePhone.find((rider) => rider.status === 'active') ?? samePhone.find((rider) => ['pending', 'payment_pending', 'incomplete'].includes(rider.status ?? 'incomplete')) ?? samePhone[0] ?? null;
    const byEmail = email ? (world.riders.find((rider) => rider.email.toLowerCase() === email) ?? null) : null;
    if (byPhone && byEmail && byPhone.id !== byEmail.id && byPhone.status === 'active') row.wrong('email', `This email belongs to ${byEmail.name || 'another account'}, but the phone number belongs to ${byPhone.name || 'someone else'}.`);
    if (email && world.drivers.some((driver) => driver.email.toLowerCase() === email)) row.wrong('email', `${email} is already a driver’s account. Use another email for the rider.`);
    const old = byEmail && byPhone?.status !== 'active' ? byEmail : (byPhone ?? byEmail);
    const active = old?.status === 'active';
    if (old && !active && !['pending', 'payment_pending', 'incomplete', null].includes(old.status)) row.wrong('name', `${old.name || name} has an account that is ${old.status === 'rejected' ? 'turned down' : `marked “${old.status}”`}. Change that under Riders first.`);
    const id = old?.id ?? newId();
    const finalEmail = settleEmail(row, email, old, id);

    const genderText = row.get('gender');
    const gender = /^(f|female|girl|woman)$/i.test(genderText) ? 'female' : /^(m|male|boy|man)$/i.test(genderText) ? 'male' : null;
    if (genderText && !gender) row.wrong('gender', `“${genderText}” should be F or M.`);
    const kindText = row.get('kind');
    const kind = !kindText ? (old?.kind ?? 'student') : /^stud/i.test(kindText) ? 'student' : /^(staff|faculty|teacher|employee)/i.test(kindText) ? 'faculty' : null;
    if (!kind) row.wrong('kind', `“${kindText}” should be Student or Staff.`);
    const ac = row.read('ac', readYesNo) ?? old?.ac ?? false;
    const guardianPhone = readPhone(row, 'guardianPhone') ?? old?.guardianPhone ?? null;
    const relationText = row.get('relation');
    const relation = relationText ? (RELATIONS.find((item) => key(item) === key(relationText)) ?? (/^(brother|sister)$/i.test(relationText) ? 'Sibling' : /^(husband|wife)$/i.test(relationText) ? 'Spouse' : /^(dad|abu)$/i.test(relationText) ? 'Father' : /^(mom|mum|ammi)$/i.test(relationText) ? 'Mother' : null)) : (old?.relation ?? null);
    if (relationText && !relation) row.wrong('relation', `“${relationText}” should be one of: ${RELATIONS.join(', ')}.`);

    /* where */
    const reasons: (Question | null | undefined)[] = [];
    let blocked = false;
    const universityText = row.get('university');
    let university: University | null = null;
    if (!universityText) row.wrong('university', 'The university is missing.');
    else {
      const { one, many } = matchUniversity(universityText);
      if (one) seenAs(universityText, (university = one).name);
      else if (many.length) row.wrong('university', `“${universityText}” fits ${many.map((item) => `“${item.name}”`).join(' and ')}. Write the full name.`, `university:${key(universityText)}`, true);
      else if (!universities.length) row.wrong('university', 'There are no universities yet. Paste the Universities list too.', 'none:university');
      else row.wrong('university', `“${universityText}” isn’t on the Universities list or saved.${guess(universityText, universities.map((item) => item.name))}`, `university:${key(universityText)}`, true);
    }
    if (university?.broken) blocked = true;
    else if (university?.waitsFor) reasons.push(university.waitsFor);
    else if (university && !university.sector) row.wrong('university', `${university.name} isn’t in a sector yet. Add it to the Universities list with its sector.`, `no-sector:${university.id}`);

    const route = row.get('route') ? findRoute(row) : (row.wrong('route', 'The home route is missing.'), null);
    let stop: Stop | null = null;
    if (!row.get('stop')) row.wrong('stop', 'The stop is missing.');
    else if (route) {
      stop = route.stops.find((item) => key(item.name) === key(row.get('stop'))) ?? null;
      if (!stop && !route.broken) row.wrong('stop', `${route.name} has no stop called “${row.get('stop')}”.${guess(row.get('stop'), route.stops.map((item) => item.name))}`, `stop:${route.id}:${key(row.get('stop'))}`, true);
      if (stop?.broken || route.broken) blocked = true;
      reasons.push(stop?.waitsFor);
    }
    const sector = university?.sector ?? null;
    if (route && sector && !blocked) {
      const link = route.links.get(sector.id);
      if (link?.broken) blocked = true;
      else if (link) reasons.push(link.waitsFor);
      else if (route.asksSector) reasons.push(route.asksSector);
      else row.wrong('route', `${route.name} doesn’t go to ${sector.name}, where ${university!.name} is.`, `link:${route.id}:${sector.id}`);
    }

    /* when */
    const plan = new Map<number, Slot>();
    const bookings = world.bookings.filter((booking) => booking.studentId === id && booking.endsOn >= tomorrow).sort((a, b) => b.endsOn.localeCompare(a.endsOn));
    const silent = rows.every((item) => !item.get('days') && !item.get('arrival') && !item.get('departure'));
    const keepRides = silent && active && bookings.length > 0;
    let someWait = false;
    if (!keepRides) {
      const taken = new Map<number, number>();
      for (const item of rows) {
        if (item !== row && item.get('name') && key(item.get('name')) !== key(name)) continue;
        const days = item.read('days', readDays);
        if (!item.get('days')) reasons.push(item.ask('days', `Which days does ${name} ride?`));
        for (const day of days ?? []) {
          if (taken.has(day)) {
            item.wrong('days', `${daysWords([day])} is also on row ${taken.get(day)}.`);
            break;
          }
          taken.set(day, item.number);
        }
        if (!item.get('arrival')) reasons.push(item.ask('arrival', `Which arrival shift does ${name} take?`));
        if (!item.get('departure')) reasons.push(item.ask('departure', `Which departure does ${name} take home?`));
        if (!sector || !route || !days) continue;
        const arrival = item.get('arrival') ? findShift(item, 'arrival', sector, 'morning') : null;
        const departure = item.get('departure') ? findShift(item, 'departure', sector, 'evening') : null;
        if (arrival?.broken || departure?.broken) blocked = true;
        if (arrival?.waitsFor || departure?.waitsFor) reasons.push(arrival?.waitsFor, departure?.waitsFor);
        if (!arrival || !departure || arrival.broken || departure.broken || arrival.waitsFor || departure.waitsFor) continue;
        for (const day of days) {
          const slots = [arrival, departure].map((shift, index) => {
            const slot = shift.days.get(day);
            const column = index ? 'departure' : 'arrival';
            if (!slot) item.wrong(column, `${sector.name}’s ${shift.name} doesn’t run on ${daysWords([day])}.`, `${column}:${shift.id}:${day}`);
            else if ('id' in slot && world.runs.some((run) => run.homeRouteId === route.id && run.shiftId === slot.id && run.off)) item.wrong(column, `${route.name} has no van on ${sector.name}’s ${shift.name}: it is switched off under Setup › Routes & shifts.`, `off:${route.id}:${slot.id}`);
            return slot;
          });
          const asks = slots.filter((slot): slot is Question => Boolean(slot && 'text' in slot));
          if (asks.length) {
            someWait = true;
            for (const question of new Set(asks)) if (!reasons.includes(question)) reasons.push(question);
          } else if (slots[0] && slots[1]) plan.set(day, { route, arrival: (slots[0] as { id: string }).id, departure: (slots[1] as { id: string }).id });
        }
      }
    }

    /* fees */
    const due = readDay(row, 'due');
    const starts = readDay(row, 'starts');
    const later = starts && starts > world.today ? starts : null;
    let feeDue = due ?? later ?? (active ? old!.feeDue : null);
    let feeStart = old?.feeStart ?? null;
    if (due && (due < addDays(world.today, -200) || due > addDays(world.today, 400))) row.wrong('due', `${dateWords(due)} is too far away. Check the year.`);
    if (later && later > addDays(world.today, 120)) row.wrong('starts', `${dateWords(later)} is too far away. Add this rider closer to the day.`);
    if (later && due && due < later) row.wrong('due', 'The first fee can’t be due before the first riding day.');
    if (!feeDue && !row.get('due') && !row.get('starts')) reasons.push(row.ask('due', `When is ${name}’s next monthly fee due?`));
    else if (!feeDue && !row.get('due')) reasons.push(row.ask('due', `When is ${name}’s next monthly fee due? They started on ${starts ? dateWords(starts) : 'an unclear date'}.`));
    if (feeDue && !(active && feeDue === old!.feeDue && old!.feeStart && !later)) {
      if (active && !owner && feeDue !== old!.feeDue) row.wrong('due', `Only the owner can change a rider’s fee date. It is ${old!.feeDue ? dateWords(old!.feeDue) : 'not set'} now.`);
      // The day of the month the fee falls on, counted from the last time it came round.
      let from = later ?? feeDue;
      if (!later) for (let months = 1; from > world.today || from.slice(8) !== feeDue.slice(8); months += 1) from = monthsLater(feeDue, -months);
      feeStart = from;
    }
    feeDue ??= null;

    if (row.failed || rows.some((item) => item.failed)) continue;
    const asked = reasons.filter(Boolean) as Question[];
    // A shift time missing on some days holds back only those days.
    const holds = asked.filter((question) => question.list !== 'shifts' || !plan.size);
    if (blocked) continue;
    if (holds.length || (!plan.size && !keepRides)) {
      const mine = new Set(rows.map((item) => item.number));
      counts.riders.waiting += 1;
      for (const question of new Set(asked)) if (question.list !== 'riders' || !mine.has(question.row!)) question.waits += 1;
      continue;
    }
    for (const question of new Set(asked)) question.waits += 1;
    if (someWait) partly += 1;

    const institution = institutionOf(university!);
    const rider: Payload['riders'][number] = {
      id, name, phone, email: finalEmail, gender: gender ?? old?.gender ?? null, route_id: university!.id, stop_id: stop!.id, institution, group_id: groupOf(institution), kind: kind!, ac,
      fee_start: feeStart, fee_due: feeDue, guardian: row.get('guardian') || old?.guardian || null, relation, guardian_phone: guardianPhone, is_new: !old,
    };
    if (isPlaceholderEmail(finalEmail)) noEmail += 1;
    if (!rider.guardian || !rider.guardian_phone) noGuardian += 1;
    if (!rider.gender) noGender += 1;
    loadedRiders.add(id);

    const savedStop = world.stops.find((item) => item.id === old?.stopId);
    const uni = (value: string | null | undefined) => universities.find((item) => item.id === value)?.name;
    const detail = active ? [
      ...(old!.name?.trim() !== name ? [was('Name', old!.name, name)] : []),
      ...(digits(old!.phone) !== digits(phone) ? [was('Phone', formatPkPhone(old!.phone), formatPkPhone(phone))] : []),
      ...(finalEmail !== old!.email ? [`Email: ${finalEmail}, so they can sign in`] : []),
      ...(rider.gender !== old!.gender ? [was('Female or male', old!.gender, rider.gender!)] : []),
      ...(rider.route_id !== old!.universityId ? [was('University', uni(old!.universityId), university!.name)] : []),
      ...(rider.stop_id !== old!.stopId ? [was('Stop', savedStop?.name, `${route!.name} · ${stop!.name}`)] : []),
      ...(rider.kind !== (old!.kind ?? 'student') ? [`Now ${rider.kind === 'faculty' ? 'staff' : 'a student'}`] : []),
      ...(ac !== old!.ac ? [ac ? 'With AC' : 'Without AC'] : []),
      ...(feeDue !== old!.feeDue ? [was('Next fee', old!.feeDue && dateWords(old!.feeDue), dateWords(feeDue!))] : []),
      ...(rider.guardian !== old!.guardian || rider.relation !== old!.relation || digits(rider.guardian_phone) !== digits(old!.guardianPhone) ? ['Guardian details'] : []),
    ] : [
      ...(old ? ['Their application is approved'] : []),
      `${route!.name} · ${stop!.name}`, university!.name, `Next fee ${dateWords(feeDue!)}${ac ? ', with AC' : ''}`,
      ...(isPlaceholderEmail(finalEmail) ? ['No email yet, so no sign-in'] : []),
    ];
    const changed = !active || detail.length > 0;

    /* rides */
    if (plan.size) {
      const runOf = (routeId: string, shiftId: string) => world.runs.find((run) => run.homeRouteId === routeId && run.shiftId === shiftId)?.id;
      const current = bookings[0];
      const same = Boolean(current) && active && rider.stop_id === old!.stopId && rider.route_id === old!.universityId && Object.keys(current.days).length === plan.size
        && [...plan].every(([day, slot]) => current.days[day] && current.days[day].morning_run_id === runOf(slot.route.id, slot.arrival) && current.days[day].evening_run_id === runOf(slot.route.id, slot.departure) && current.days[day].morning_run_id);
      const from = later ?? tomorrow;
      if (!same) {
        const semester = world.semesters.find((term) => key(term.university) === key(institution) && term.endsOn >= from);
        if (semester) booked.semester.add(`${institution}, until ${dateWords(semester.endsOn)}`);
        else booked.month += 1;
        payload.rides.push({ student_id: id, name, kind: semester ? 'semester' : 'month', from, days: Object.fromEntries([...plan].map(([day, slot]) => [day, { route: slot.route.id, arrival: slot.arrival, departure: slot.departure }])) });
        const shiftName = (shiftId: string) => [...shiftNames.values()].find((item) => [...item.days.values()].some((slot) => 'id' in slot && slot.id === shiftId))?.name;
        const kinds = new Map<string, number[]>();
        for (const [day, slot] of [...plan].sort((a, b) => a[0] - b[0])) {
          const label = `${shiftName(slot.arrival)} and ${shiftName(slot.departure)}`;
          kinds.set(label, [...(kinds.get(label) ?? []), day]);
        }
        detail.push(...[...kinds].map(([label, days]) => `Rides ${daysWords(days)}: ${label}`));
      }
      for (const [day, slot] of plan) {
        if (later && later > tomorrow) continue;
        for (const [leg, shiftId] of [['morning', slot.arrival], ['evening', slot.departure]] as const) {
          const name = [...shiftNames.values()].find((item) => item.leg === leg && [...item.days.values()].some((value) => 'id' in value && value.id === shiftId))!;
          const at = `${slot.route.id}:${name.id}`;
          const need = seatsNeeded.get(at) ?? { route: slot.route, shift: `${[...sectors.values()].find((item) => item.id === name.sectorId)?.name} · ${name.name}`, leg, days: new Map<number, number>() };
          need.days.set(day, (need.days.get(day) ?? 0) + 1);
          seatsNeeded.set(at, need);
        }
      }
    }
    if (changed) payload.riders.push(rider);
    note('riders', row.number, !old || !active ? 'new' : detail.length ? 'change' : 'same', name, detail);
  }

  /* ---------- good to know ---------- */

  const vansOn = (routeId: string) => [...vans.values()].filter((van) => van.routeId === routeId && !van.waitsFor && !van.broken && !['maintenance', 'retired'].includes(world.vans.find((item) => item.id === van.id)?.status ?? ''));
  const seatsOn = (routeId: string) => vansOn(routeId).reduce((sum, van) => sum + van.seats, 0);
  for (const route of new Set([...seatsNeeded.values()].map((need) => need.route))) if (!vansOn(route.id).length) notes.push(`${route.name} has riders but no van. The board will show them without one until you choose it.`);
  for (const need of seatsNeeded.values()) {
    const most = Math.max(...need.days.values());
    const seats = seatsOn(need.route.id);
    if (seats && most > seats) notes.push(`${need.route.name}, ${need.shift}: ${most} riders for ${plural(seats, 'seat')}. The board will suggest what to do.`);
  }
  if (rowCount('vans') || rowCount('drivers')) {
    const driven = new Set([...driverVan.values()].filter(Boolean));
    const alone = [...vans.values()].filter((van) => van.routeId && !van.waitsFor && !van.broken && !driven.has(van.id));
    if (alone.length) notes.push(`No usual driver yet for ${alone.map((van) => van.name).join(', ')}. The board only uses vans with a driver.`);
  }
  if (payload.rides.length) {
    if (booked.month) notes.push(`Rides are booked for one month from the first day for ${plural(booked.month, 'rider')}. Set semester dates under Setup › Calendar first to book the whole semester.`);
    for (const line of booked.semester) notes.push(`Rides are booked for the semester: ${line}.`);
  }
  if (partly) notes.push(`${plural(partly, 'rider')} will ride only on the days whose times are known.`);
  if (noEmail) notes.push(`${plural(noEmail, 'rider has', 'riders have')} no email, so they can’t sign in yet. They still get a seat, and you can add the email later with the same phone number.`);
  if (noGuardian) notes.push(`${plural(noGuardian, 'rider has', 'riders have')} no guardian name or phone.`);
  if (noGender) notes.push(`${plural(noGender, 'rider has', 'riders have')} no F or M, so the driver’s list won’t show it.`);

  function rowCount(name: ListKey) {
    return counts[name].rows;
  }
  const weekday = ((new Date(`${tomorrow}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  const tomorrowRows = [...seatsNeeded.values()].filter((need) => need.days.get(weekday)).map((need) => ({ route: need.route.name, shift: need.shift, leg: need.leg, riders: need.days.get(weekday)!, seats: seatsOn(need.route.id) }))
    .sort((a, b) => Number(a.leg === 'evening') - Number(b.leg === 'evening') || a.shift.localeCompare(b.shift) || a.route.localeCompare(b.route));

  const order = (item: Spot) => LISTS.findIndex((list) => list.key === item.list) * 10000 + (item.row ?? 0);
  problems.sort((a, b) => order(a) - order(b));
  questions.sort((a, b) => order(a) - order(b));
  const anything = Object.values(payload).some((rows) => rows.length > 0) || emails.length > 0;
  return {
    payload,
    emails,
    preview: {
      problems, questions, changes, notes, counts,
      tomorrow: { date: tomorrow, closed: world.tomorrowClosed, riders: tomorrowRows.filter((row) => row.leg === 'morning').reduce((sum, row) => sum + row.riders, 0), rows: tomorrowRows },
      ready: anything && problems.length === 0,
    },
  };
}

/** The owner's questions as one WhatsApp message. */
export function questionsText(questions: Question[]): string {
  const lists = LISTS.map((list) => ({ list, mine: questions.filter((question) => question.list === list.key) })).filter((item) => item.mine.length);
  let number = 0;
  return ['*Eagles Elite: please answer these*', ...lists.map(({ list, mine }) => `*${list.title}*\n${mine.map((question) => `${(number += 1)}. ${question.text}`).join('\n')}`)].join('\n\n');
}
