import { key, toCsv, type Grid } from './parse';

/** The lists the office fills in, in the order they depend on each other. */
export type ListKey = 'universities' | 'routes' | 'shifts' | 'vans' | 'drivers' | 'riders';

export type Column = {
  key: string;
  /** The column's name in the template. */
  name: string;
  /** Other names the office may already use. */
  also?: string[];
  /** The list can't be read without this column. */
  must?: boolean;
  help: string;
  example: string[];
};
export type List = { key: ListKey; title: string; one: string; many: string; hint: string; columns: Column[] };

export const MAX_ROWS = 1000;
export const MAX_CELL = 200;

export const LISTS: List[] = [
  {
    key: 'universities', title: 'Universities and fees', one: 'university', many: 'universities',
    hint: 'Which sector each university is in, and its monthly fee.',
    columns: [
      { key: 'name', name: 'University', also: ['Campus', 'Place of study', 'Institute', 'University name'], must: true, help: 'As it should show in the app', example: ['University one', 'University two'] },
      { key: 'sector', name: 'Sector', also: ['Sector name'], help: 'Universities one van can serve together share a sector', example: ['Sector A', 'Sector A'] },
      { key: 'fee', name: 'Monthly fee', also: ['Fee', 'Fees', 'Fare', 'Monthly fees', 'Monthly fee PKR', 'Price'], help: 'In rupees, without AC', example: ['10,000', '12,000'] },
    ],
  },
  {
    key: 'routes', title: 'Home routes and stops', one: 'stop', many: 'stops',
    hint: 'One row for each stop, in the order the van reaches them.',
    columns: [
      { key: 'route', name: 'Home route', also: ['Route', 'Route name'], must: true, help: 'The same name on every row of that route', example: ['Route A', 'Route A', 'Route A'] },
      { key: 'area', name: 'Home area', also: ['Area'], help: 'Optional. A sign-up area, to group routes on the board', example: ['', '', ''] },
      { key: 'stop', name: 'Stop', also: ['Stop name', 'Pickup stop', 'Pickup point'], must: true, help: 'One stop on each row', example: ['First stop', 'Second stop', 'Third stop'] },
      { key: 'minutes', name: 'Minutes from first stop', also: ['Minutes', 'Minutes after first stop'], help: 'How long after the first stop the van gets here. 0 for the first', example: ['0', '10', '20'] },
      { key: 'sector', name: 'Goes to sector', also: ['Sector', 'To sector'], help: 'Each sector this route goes to, one on each row', example: ['Sector A', 'Sector B', ''] },
      { key: 'trip', name: 'Minutes to sector', also: ['Minutes to gate', 'Trip minutes'], help: 'From the first stop to that sector’s gates', example: ['55', '65', ''] },
    ],
  },
  {
    key: 'shifts', title: 'Shift times', one: 'shift', many: 'shifts',
    hint: 'When students must be at the gate, and when vans leave it. Fridays have their own column.',
    columns: [
      { key: 'sector', name: 'Sector', must: true, help: 'Each sector has its own times', example: ['Sector A', 'Sector A'] },
      { key: 'leg', name: 'Arrival or departure', also: ['Direction', 'Type', 'Arrival/Departure'], must: true, help: 'Arrival is the morning trip, departure is the way home', example: ['Arrival', 'Departure'] },
      { key: 'shift', name: 'Shift', also: ['Shift name', 'Name'], must: true, help: 'Riders are matched to it by this name', example: ['1st shift', '1st departure'] },
      { key: 'week', name: 'Monday to Thursday', also: ['Mon-Thu', 'Mon to Thu', 'Time', 'Monday-Thursday', 'Mon-Thurs'], help: 'With AM or PM. Write “no” if there is none', example: ['8:00 AM', '2:00 PM'] },
      { key: 'friday', name: 'Friday', also: ['Fri', 'Friday time'], help: 'Even when it is the same. Write “no” if there is none', example: ['8:00 AM', '12:30 PM'] },
      { key: 'saturday', name: 'Saturday', also: ['Sat', 'Saturday time'], help: 'Optional. Empty means no Saturday trip', example: ['', ''] },
    ],
  },
  {
    key: 'vans', title: 'Vans', one: 'van', many: 'vans',
    hint: 'Every vehicle, with the seats students can sit in.',
    columns: [
      { key: 'number', name: 'Van', also: ['Van number', 'Vehicle', 'Vehicle number', 'Number', 'Registration'], must: true, help: 'The number you call it by', example: ['Van 1', 'Van 2'] },
      { key: 'type', name: 'Type', also: ['Vehicle type'], help: 'Coaster, Hiace, Van, Bus or Other', example: ['Coaster', 'Hiace'] },
      { key: 'seats', name: 'Seats', also: ['Seat capacity', 'Capacity', 'Student seats'], help: 'For students, without the driver', example: ['28', '17'] },
      { key: 'route', name: 'Home route', also: ['Route'], help: 'The route it does every day. Empty for a spare van', example: ['Route A', 'Route B'] },
      { key: 'sector', name: 'Sector', help: 'Optional. Only if it always goes to the same one', example: ['', 'Sector A'] },
    ],
  },
  {
    key: 'drivers', title: 'Drivers', one: 'driver', many: 'drivers',
    hint: 'Each driver and the van they usually drive.',
    columns: [
      { key: 'name', name: 'Name', also: ['Driver', 'Driver name', 'Full name'], must: true, help: 'Riders see this', example: ['Driver one', 'Driver two'] },
      { key: 'phone', name: 'Phone', also: ['Mobile', 'Phone number', 'Contact', 'Mobile number'], must: true, help: 'Their own mobile', example: ['0300 0000001', '0300 0000002'] },
      { key: 'email', name: 'Email', also: ['Email address'], help: 'They sign in with it. Without one they can’t use the driver app', example: ['driver@example.com', ''] },
      { key: 'cnic', name: 'CNIC', also: ['CNIC number'], help: 'Optional. 13 digits', example: ['', ''] },
      { key: 'van', name: 'Van', also: ['Usual van', 'Vehicle', 'Van number'], help: 'Empty for a spare driver', example: ['Van 1', 'Van 2'] },
      { key: 'licence', name: 'Licence expires', also: ['Licence expiry', 'License expiry', 'License expires'], help: 'Optional. Day first', example: ['30 Jun 2028', ''] },
    ],
  },
  {
    key: 'riders', title: 'Current riders', one: 'rider', many: 'riders',
    hint: 'Everyone riding now. If someone’s shifts differ by day, give them a second row.',
    columns: [
      { key: 'name', name: 'Name', also: ['Student', 'Student name', 'Full name', 'Rider'], must: true, help: 'Full name', example: ['Rider one', 'Rider two'] },
      { key: 'phone', name: 'Phone', also: ['Mobile', 'Phone number', 'Contact', 'Mobile number', 'Student phone'], must: true, help: 'Their own mobile, not a parent’s', example: ['0300 0000011', '0300 0000012'] },
      { key: 'email', name: 'Email', also: ['Email address'], help: 'They sign in with it. Without one they still get a seat', example: ['rider@example.com', ''] },
      { key: 'gender', name: 'Female or male', also: ['Gender', 'Sex', 'M/F', 'Female/Male'], help: 'F or M', example: ['F', 'M'] },
      { key: 'university', name: 'University', also: ['Campus', 'Institute', 'Place of study'], must: true, help: 'As on the universities list', example: ['University one', 'University two'] },
      { key: 'route', name: 'Home route', also: ['Route'], must: true, help: 'As on the home routes list', example: ['Route A', 'Route A'] },
      { key: 'stop', name: 'Stop', also: ['Pickup stop', 'Pickup point', 'Stop name'], must: true, help: 'Where the van picks them up', example: ['First stop', 'Second stop'] },
      { key: 'days', name: 'Riding days', also: ['Days', 'Class days'], help: 'Like Mon-Fri, or Mon, Wed, Fri', example: ['Mon-Fri', 'Mon, Wed, Fri'] },
      { key: 'arrival', name: 'Arrival shift', also: ['Morning shift', 'Shift', 'Arrival'], help: 'As on the shift times list', example: ['1st shift', '1st shift'] },
      { key: 'departure', name: 'Departure shift', also: ['Departure', 'Return shift', 'Evening shift'], help: 'As on the shift times list', example: ['1st departure', '1st departure'] },
      { key: 'due', name: 'Next fee date', also: ['Next fee due', 'Fee due date', 'Fee date', 'Due date'], help: 'When their next monthly fee is due. Day first', example: ['15 Jan 2027', '1 Feb 2027'] },
      { key: 'starts', name: 'First riding day', also: ['Start date', 'Starts on'], help: 'Optional. Only for someone who hasn’t started yet', example: ['', ''] },
      { key: 'ac', name: 'AC', also: ['Wants AC'], help: 'Yes or no. Empty means no', example: ['yes', ''] },
      { key: 'kind', name: 'Student or staff', also: ['Rider type', 'Student/Staff'], help: 'Optional. Empty means student', example: ['', 'staff'] },
      { key: 'guardian', name: 'Guardian name', also: ['Guardian', 'Father name', 'Parent name'], help: 'Optional, but the office needs it in an emergency', example: ['Guardian one', ''] },
      { key: 'relation', name: 'Guardian relation', also: ['Relation'], help: 'Father, Mother, Guardian, Sibling, Spouse or Other', example: ['Father', ''] },
      { key: 'guardianPhone', name: 'Guardian phone', also: ['Father phone', 'Parent phone', 'Guardian mobile', 'Guardian contact', 'Emergency contact'], help: 'Optional', example: ['0300 0000021', ''] },
    ],
  },
];

export const listOf = (name: ListKey) => LISTS.find((list) => list.key === name)!;
export type Lists = Partial<Record<ListKey, Grid>>;

/** Only the column names, so nothing made up can be saved by mistake. */
export const templateCsv = (list: List) => toCsv([list.columns.map((column) => column.name)]);
export const templateName = (list: List) => `eagles-elite-${list.key}.csv`;

/** Which column of the pasted sheet holds which field. */
export function readHeader(list: List, header: string[]): { at: Record<string, number>; missing: string[]; unused: string[]; twice: string[]; found: number } {
  const at: Record<string, number> = {};
  const unused: string[] = [];
  const twice: string[] = [];
  // Exact names first, so "Sector" never takes the place of "Goes to sector".
  const exact = new Map(list.columns.map((column) => [key(column.name), column.key]));
  const other = new Map(list.columns.flatMap((column) => (column.also ?? []).map((name) => [key(name), column.key] as const)));
  const names = header.map((cell) => key(cell));
  names.forEach((name, index) => {
    const field = exact.get(name);
    if (!field) return;
    if (at[field] === undefined) at[field] = index;
    else twice.push(header[index]);
  });
  names.forEach((name, index) => {
    if (!name || exact.has(name)) return;
    const field = other.get(name);
    if (field && at[field] === undefined) at[field] = index;
    else unused.push(header[index]);
  });
  return { at, unused, twice, found: Object.keys(at).length, missing: list.columns.filter((column) => column.must && at[column.key] === undefined).map((column) => column.name) };
}

/** The row with the column names: it may sit under a title or two. */
export function findHeader(list: List, grid: Grid) {
  const top = grid.slice(0, 5).map((row) => readHeader(list, row));
  const index = top.reduce((found, item, at) => (item.found > top[found].found ? at : found), 0);
  return { index, header: top[index] };
}

/** The grid with one column's cell changed on these rows (as numbered in the sheet). Adds the column when it isn't there. */
export function setCells(name: ListKey, grid: Grid, rows: number[], column: string, value: string): Grid {
  const list = listOf(name);
  const { index, header } = findHeader(list, grid);
  const known = header.at[column];
  const at = known ?? Math.max(...grid.map((row) => row.length));
  const put = (cells: string[], text: string) => {
    const next = [...cells];
    while (next.length <= at) next.push('');
    next[at] = text;
    return next;
  };
  return grid.map((cells, number) => {
    if (rows.includes(number + 1)) return put(cells, value.trim());
    return number === index && known === undefined ? put(cells, list.columns.find((item) => item.key === column)!.name) : cells;
  });
}
