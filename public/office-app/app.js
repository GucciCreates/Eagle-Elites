{
const $ = (s, e = document) => e.querySelector(s), box = $('#box');
const say = (t) => { $('#said').textContent = t; clearTimeout(say.t); say.t = setTimeout(() => { $('#said').textContent = ''; }, 3600); };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rs = (n) => `PKR ${Math.round(n).toLocaleString('en-US')}`, many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const mins = (t) => { const [, h, m, x] = t.match(/(\d+):(\d+) (\w+)/); return (h % 12 + (x === 'PM' ? 12 : 0)) * 60 + +m; };
const clock = (n) => `${Math.floor(n / 60) % 12 || 12}:${String(n % 60).padStart(2, '0')} ${n >= 720 ? 'PM' : 'AM'}`;
const from24 = (v) => { const [h, m] = v.split(':').map(Number); return clock(h * 60 + m); };
const to24 = (t) => { const n = mins(t); return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };

/* ---- Example data. Stops and most times are the office's own; everything else is made up. ---- */
const NOW = 680, DAYS = ['Today, Monday 4 January', 'Tomorrow, Tuesday 5 January'];
const FEE = 14000;
const VANS = [['757', 'White coaster', 28, 'Example driver 1'], ['612', 'White coaster', 28, 'Example driver 2'], ['982', 'White coaster', 28, 'Example driver 3'], ['9572', 'Hiace', 17, 'Example driver 4'], ['204', 'Hiace', 17, 'Example driver 5'], ['8944', 'Hiace', 18, 'Example driver 6'], ['8186', 'Hiace', 17, 'Example driver 7'], ['9516', 'Hiace', 17, 'Example driver 8'], ['878', 'Hiace', 18, 'Example driver 9']]
  .map(([id, type, seats, driver]) => ({ id, type, seats, driver, phone: '03XX XXXXXXX', off: false }));
const AREAS = ['Hassan Abdal', 'Wah Cantt', 'Taxila', 'B-17 and D-17'];
const STOPS = [
  [[1, 'Qaiser Karyana', '6:40 AM'], [1, 'Gadwal', '']],
  [[0, 'Abbottabad Morh', '8:17 AM'], [0, 'Prince Cafe', '8:19 AM'], [1, 'Qadir Town', '8:22 AM'], [1, 'Uppal Chowk', '8:27 AM'], [1, 'Basti Chowk', '8:30 AM'], [1, 'Shareef Hospital', '8:46 AM'], [2, 'Comsats University Stop', '9:08 AM'], [2, 'Shell Pump Taxila', '9:14 AM'], [3, 'B17 Gate 1 Opposite', '9:21 AM'], [3, 'D17 Gate Opposite', '9:25 AM']],
  [[0, 'Prince Cafe', '9:28 AM'], [1, 'Qadir Town', '9:33 AM'], [1, 'Uppal Chowk', '9:39 AM'], [1, 'Shareef Hospital', '10:00 AM'], [2, 'Comsats University Stop', '10:19 AM'], [3, 'B17 Gate 1 Opposite', '10:33 AM']],
  [[1, 'Barrier 3 GT Road Stop', '12:05 PM'], [1, 'Malakand Stop', '12:10 PM'], [2, 'Shell Pump Taxila', '12:34 PM'], [3, 'D17 Gate Opposite', '12:47 PM']],
].map((l) => l.map(([area, name, time]) => ({ area, name, time })));
const T = {
  arrival: ['8:30 AM', '9:50 AM', '11:20 AM', '1:20 PM'].map((time, i) => ({ time, name: ['1st shift (morning)', '2nd shift', '3rd shift', '4th shift'][i], close: '5:00 PM' })),
  departure: [['12:35 PM', '10:00 AM'], ['2:35 PM', '11:00 AM'], ['3:05 PM', '12:00 PM'], ['4:30 PM', '1:00 PM'], ['5:40 PM', '2:00 PM'], ['7:40 PM', '4:00 PM']].map(([time, close]) => ({ time, close })),
};
let SETS = [
  { name: 'Normal week', times: T.departure.map((t) => ({ ...t })) },
  { name: 'Exam week', times: [['11:30 AM', '9:00 AM'], ['1:30 PM', '10:00 AM'], ['4:30 PM', '1:00 PM']].map(([time, close]) => ({ time, close })) },
  { name: 'Ramzan', times: [['12:00 PM', '9:30 AM'], ['1:30 PM', '10:30 AM'], ['3:00 PM', '12:00 PM']].map(([time, close]) => ({ time, close })) },
], using = 'Normal week';
const UNI = [['Air University', 'E9'], ['Bahria University', 'E8'], ['NDU', 'E9'], ['FAST', 'H11']];
const F = ['Ayesha', 'Hamza', 'Zainab', 'Bilal', 'Fatima', 'Usman', 'Maryam', 'Ali', 'Hira', 'Saad', 'Iqra', 'Omar', 'Noor', 'Talha', 'Sana', 'Danish'], L = ['Khan', 'Ahmed', 'Malik', 'Raza', 'Shah', 'Iqbal', 'Butt', 'Awan', 'Mirza', 'Qureshi'];
const S = Array.from({ length: 128 }, (_, i) => {
  const a = i < 44 ? 0 : i < 84 ? 1 : i < 110 ? 2 : 3, stop = STOPS[a][(i * 7 + (i >> 3)) % STOPS[a].length];
  return { i, name: `${F[i % 16]} ${L[(i * 7 + (i >> 4)) % 10]}`, uni: (i * 5 + (i >> 2)) % 4, a, stop: stop.name, area: stop.area,
    d: Math.min(5, a + ((Math.imul(i + 3, 2654435761) >>> 24) % 3 ? 1 : 0) + (i % 9 === 0 ? 1 : 0)), fee: i % 16 === 9 ? 12500 : FEE, paid: i % 9 === 4 ? 'bad' : 'good', due: (i * 4) % 9 + 5, ac: i === 30 };
});
const PAYS = [
  { s: 13, how: 'bank', ref: 'FT-48201', when: 'Today, 9:12 AM' },
  { s: 22, how: 'Hammad', when: 'Today, 8:40 AM' },
  { s: 31, how: 'bank', ref: 'FT-47733', when: 'Yesterday', same: 'Hira Shah’s payment, accepted 2 January' },
  { s: 40, how: 'Driver of 757', when: 'Yesterday', call: true },
];
PAYS.forEach((p) => { S[p.s].paid = 'wait'; });
const CASH = { Hammad: 42000, Waleed: 14000, 'Transport organizer': 28000, 'Driver of 757': 14000 };
let IN = { bank: 1064000, cash: 196000 };
const OUT = [['Driver salaries', 310000], ['Van payments', 265000], ['Petrol', 348000], ['Repairs', 41000]];
let NEW = [{ name: 'Laiba Hussain', uni: 0, when: 'Sent this morning' }, { name: 'Ahsan Tariq', uni: 3, when: 'Sent yesterday' }];
let ASK = [{ s: 57, kind: 'late', text: 'Wants 4:30 PM today instead of 2:35 PM. Voting had closed.' }, { s: 71, kind: 'leave', text: 'Wants to leave the service. Reason: moving to a hostel.' }];
const PAGES = { departures: 'Departures', arrivals: 'Arrivals', payments: 'Payments', students: 'Students', messages: 'Messages', settings: 'Times and vans' };
const MAY = { Admin: Object.keys(PAGES), Operations: ['departures', 'arrivals', 'students', 'messages', 'settings'], Finance: ['payments', 'students'] };

/* ---- Who rides when, and in which van ---- */
let role = 'Admin', day = 0, tab = {}, moved = {}, trips = {}, find = '';
const key = (k, n, d = day) => `${k}-${d}-${n}`;
const trip = (k, n, d = day) => (trips[key(k, n, d)] ??= { vans: [], who: {}, late: {}, road: {}, sent: false });
const off = (s, d) => (s.i * 7 + d * 5) % 11 === 0;
const timeOf = (s, k, d) => (k === 'arrival' ? s.a : moved[`${d}-${s.i}`] ?? s.d);
const riders = (k, n, d = day) => S.filter((s) => !s.gone && !off(s, d) && timeOf(s, k, d) === n);
const vanOf = (s, t) => t.who[s.i];
const inVan = (id, k, n, d = day) => { const t = trip(k, n, d); return riders(k, n, d).filter((s) => vanOf(s, t) === id); };
const noVan = (k, n, d = day) => { const t = trip(k, n, d); return riders(k, n, d).filter((s) => !vanOf(s, t)); };
const van = (id) => VANS.find((v) => v.id === id);
const stopTime = (s) => STOPS[s.a].find((x) => x.name === s.stop)?.time;
const put = (list, k, n, id, d = day) => {
  const t = trip(k, n, d);
  list.forEach((s) => { if (id) t.who[s.i] = id; else delete t.who[s.i]; });
  t.vans = VANS.map((v) => v.id).filter((v) => inVan(v, k, n, d).length);
  if (t.sent) t.changed = true;
  t.sent = false;
};
/* Another trip on the same day that is too close for one van to do both. */
const busy = (id, k, n, d = day) => T[k].findIndex((x, m) => m !== n && !x.cancelled && trip(k, m, d).vans.includes(id) && Math.abs(mins(x.time) - mins(T[k][n].time)) < 110);
const closed = (k, n, d = day) => (k === 'arrival' ? d === 0 : d === 0 && (T[k][n].shut || mins(T[k][n].close) <= NOW));
const gone = (k, n, d = day) => d === 0 && mins(T[k][n].time) <= NOW;
const extra = (k, n, d = day) => trip(k, n, d).vans.reduce((x, id) => x + Math.max(0, inVan(id, k, n, d).length - van(id).seats), 0);
function state(k, n, d = day) {
  const t = trip(k, n, d), left = noVan(k, n, d).length, all = riders(k, n, d).length;
  if (T[k][n].cancelled && d === 0 && k === 'departure') return ['', 'Cancelled'];
  if (!all) return ['', 'Nobody yet'];
  if (extra(k, n, d)) return ['bad', `${extra(k, n, d)} extra`];
  if (gone(k, n, d)) return ['', k === 'arrival' ? 'Arrived' : 'Left'];
  if (t.sent) return ['good', many(t.vans.length, 'van')];
  if (t.changed) return ['do', 'Send again'];
  if (!left) return ['do', 'Ready to send'];
  return closed(k, n, d) || k === 'arrival' ? ['do', left === all ? 'Choose vans' : `${left} without a van`] : ['wait', 'Voting open'];
}
const byArea = (k, n, ids, d) => ids.forEach((id, a) => id && put(riders(k, n, d).filter((s) => s.area === a), k, n, id, d));
for (const d of [0, 1]) {
  put(riders('arrival', 0, d).filter((s) => s.stop === 'Qaiser Karyana'), 'arrival', 0, '757', d); put(riders('arrival', 0, d).filter((s) => s.stop === 'Gadwal'), 'arrival', 0, '612', d);
  byArea('arrival', 1, ['9572', '8944', '204', '8186'], d); byArea('arrival', 2, ['9516', '878', '9516', '878'], d); byArea('arrival', 3, [null, '982', '982', '982'], d);
}
byArea('departure', 0, ['757', '757', '612', '612'], 0);
for (const n of [0, 1, 2, 3]) trip('arrival', n, 0).sent = true;
trip('arrival', 0, 1).sent = true; trip('departure', 0, 0).sent = true;

/* ---- Small pieces ---- */
const pill = ([c, t]) => `<span class="pill ${c}">${t}</span>`;
const seg = (name, items, on) => `<div class="seg">${items.map(([v, t]) => `<button data-tab="${name}" data-v="${v}" aria-pressed="${String(v) === String(on)}">${t}</button>`).join('')}</div>`;
const PAID = { good: ['good', 'Paid'], bad: ['bad', 'Not paid'], wait: ['wait', 'To check'] };
const sheet = (h) => { box.innerHTML = `<div class="sheet">${h}</div>`; if (!box.open) box.showModal(); box.scrollTop = 0; };
const done = (t) => { box.close(); draw(); if (t) say(t); };
const close = '<button class="btn" data-do="close">Close</button>';
const vanPick = (attrs, on, k, n, label) => `<select ${attrs} aria-label="${esc(label)}" ${on ? '' : 'class="pickvan"'}><option value="">${on === undefined ? 'Several vans' : 'Choose a van'}</option>${VANS.map((v) => {
  const free = v.seats - inVan(v.id, k, n).length, b = busy(v.id, k, n);
  return `<option value="${v.id}" ${on === v.id ? 'selected' : ''} ${v.off || b >= 0 ? 'disabled' : ''}>${v.id}, ${v.off ? 'not running today' : b >= 0 ? `out at ${T[k][b].time}` : `${Math.max(0, free)} free`}</option>`;
}).join('')}</select>`;
const cashHeld = () => Object.values(CASH).reduce((a, b) => a + b, 0);

/* ---- Pages ---- */
function home() {
  const may = MAY[role], dep = T.departure.map((t, n) => [t, n]).filter(([, n]) => !gone('departure', n, 0)), tomorrow = T.arrival.reduce((x, _, n) => x + riders('arrival', n, 1).length, 0);
  const checks = PAYS.length, asks = ASK.length + NEW.length;
  const tile = (id, text, todo) => (may.includes(id) ? `<button class="tile" data-go="${id}"><b>${PAGES[id]}</b><span class="${todo ? 'todo' : ''}">${text}</span></button>` : '');
  return `<h2>Monday 4 January, 11:20 AM</h2>
  ${may.includes('departures') ? `<div class="big2">
   <button class="tile gold" data-go="departures"><b>Departures today</b><ul>${dep.slice(0, 5).map(([t, n]) => `<li><time>${t.time}</time><strong>${many(riders('departure', n, 0).length, 'student')}</strong><span>${state('departure', n, 0)[1]}</span></li>`).join('')}</ul></button>
   <button class="tile sky" data-go="arrivals"><b>Arrivals tomorrow</b><ul>${AREAS.map((a, i) => `<li style="grid-template-columns:1fr auto"><span>${a}</span><strong>${T.arrival.reduce((x, _, n) => x + riders('arrival', n, 1).filter((s) => s.area === i).length, 0)}</strong></li>`).join('')}</ul><span class="foot">${tomorrow} coming so far. Voting closes at 5:00 PM.</span></button></div>` : ''}
  <div class="small4">${tile('payments', checks ? `${checks} to check` : 'All checked', checks)}${tile('students', role === 'Finance' ? 'Find a student' : [NEW.length && `${NEW.length} new`, ASK.length && many(ASK.length, 'request')].filter(Boolean).join(', ') || 'Nothing waiting', role !== 'Finance' && asks)}${tile('messages', 'Write to everyone')}${tile('settings', `Using ${esc(using)}`)}</div>`;
}
const list = (k) => () => `<div class="top">${seg('day', [[0, 'Today'], [1, 'Tomorrow']], day)}<button class="btn" data-do="summary" data-k="${k}">Van summary</button></div>
  <p class="mute">${DAYS[day]}. ${T[k].reduce((x, _, n) => x + riders(k, n).length, 0)} students ${k === 'arrival' ? 'coming' : 'going home'}.</p>
  <div class="card list">${T[k].map((t, n) => `<button class="row time" data-go="${k}-${n + 1}"><time>${t.time}</time><span><b>${many(riders(k, n).length, 'student')}</b><small>${t.name ?? (closed(k, n) ? '' : `Closes ${t.close}`)}</small></span>${pill(state(k, n))}<i aria-hidden="true">›</i></button>`).join('')}</div>
  ${k === 'departure' ? '<button class="btn" data-go="settings">Change the times, or use a saved set</button>' : ''}`;
function onTrip(k, n) {
  const t = trip(k, n), all = riders(k, n), left = noVan(k, n), over = extra(k, n), isGone = gone(k, n), T0 = T[k][n], groups = AREAS.map((a, i) => [a, all.filter((s) => s.area === i), i]);
  const kid = (s) => `<div class="kid"><button data-person="${s.i}">${s.name}<small>${UNI[s.uni][0]}</small></button>${vanPick(`data-kid="${k}-${n}-${s.i}"`, vanOf(s, t) ?? '', k, n, `Van for ${s.name}`)}</div>`;
  const same = (l) => { const ids = [...new Set(l.map((s) => vanOf(s, t) ?? ''))]; return ids.length === 1 ? ids[0] : undefined; };
  const cancelled = state(k, n)[1] === 'Cancelled';
  return `<div class="top"><div><h2>${T0.time} ${k}</h2><p class="mute">${T0.name ? `${T0.name}. ` : ''}${DAYS[day]}</p></div>${pill(state(k, n))}</div>
  ${cancelled ? '<div class="card empty"><b>This departure is cancelled</b>Its students were moved to the next one and got an alert.</div>' : !all.length ? '<div class="card empty"><b>Nobody has picked this time</b></div>' : `
  ${over ? `<p class="warn bad">${over} more than the seats. Move some students to another van.</p>` : ''}
  <div class="split"><section class="card"><div class="top"><h3>${many(all.length, 'student')}</h3><span class="mute">${closed(k, n) ? 'Voting closed' : `Voting closes ${k === 'arrival' ? 'today ' : day ? 'tomorrow ' : ''}at ${T0.close}`}</span></div>
   ${groups.filter((g) => g[1].length).map(([name, l, area]) => `<div class="group"><div class="two" style="align-items:center"><div><b>${name}</b><br><small>${many(l.length, 'student')}</small></div>${vanPick(`data-group="${k}-${n}-${esc(name)}"`, same(l), k, n, `Van for ${name}`)}</div>
    <details data-id="${esc(name)}"><summary>${k === 'arrival' ? 'Stops and names' : 'Names'}</summary>${k === 'arrival' ? STOPS[n].filter((x) => x.area === area).map((x) => [x, l.filter((s) => s.stop === x.name)]).filter((x) => x[1].length).map(([x, w]) => `<div class="substop"><div><b>${esc(x.name)}</b><br><small>${x.time || 'Time not set'}, ${many(w.length, 'student')}</small></div>${vanPick(`data-group="${k}-${n}-${esc(x.name)}"`, same(w), k, n, `Van for ${x.name}`)}</div>${w.map(kid).join('')}`).join('') : l.map(kid).join('')}</details></div>`).join('')}</section>
  <section style="display:grid;gap:12px">${t.vans.map((id) => { const v = van(id), l = inVan(id, k, n), late = t.late[id];
    return `<div class="card van"><div class="top"><span class="plate">${id}</span><b class="num">${l.length} of ${v.seats} seats</b></div><div class="bar ${l.length > v.seats ? 'over' : ''}"><i style="width:${Math.min(100, l.length / v.seats * 100)}%"></i></div>
    <p>${v.type}, ${v.driver}</p>${late ? `<p><span class="pill bad">${late} minutes late</span></p>` : ''}
    <ul class="stops">${k === 'arrival' ? STOPS[n].filter((x) => l.some((s) => s.stop === x.name)).map((x) => `<li><time>${x.time ? clock(mins(x.time) + (late || 0)) : 'Not set'}</time><span>${x.name}</span><b>${l.filter((s) => s.stop === x.name).length}</b></li>`).join('') : AREAS.map((a, i) => { const c = l.filter((s) => s.area === i).length; return c ? `<li style="grid-template-columns:1fr auto"><span>${a}</span><b>${c}</b></li>` : ''; }).join('')}</ul>
    ${k === 'departure' ? `<label><span class="mute" style="font-weight:400">Road</span><select data-road="${n}-${id}">${['Margalla Road', 'Kashmir Highway'].map((r) => `<option ${t.road[id] === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>` : ''}
    <div class="two"><button class="btn slim" data-do="late" data-k="${k}" data-n="${n}" data-id="${id}">Running late</button><button class="btn slim" data-do="swap" data-k="${k}" data-n="${n}" data-id="${id}">Change van</button></div></div>`; }).join('') || '<div class="card empty"><b>No vans yet</b>Choose a van beside each area.</div>'}
   ${isGone ? '' : `<div class="card">${t.changed ? '<p class="warn do">You changed a van after sending. Students still see the old one until you send again.</p>' : ''}${t.sent ? '<p class="warn good">Sent. Each student sees only their own van.</p>' : `<button class="btn gold" data-do="send" data-k="${k}" data-n="${n}" ${left.length ? 'disabled' : ''}>${over ? `Send anyway, ${over} extra` : 'Send vans to students'}</button><p class="mute">${left.length ? `${many(left.length, 'student')} still ${left.length === 1 ? 'needs' : 'need'} a van.` : 'Each student sees only their own van.'}</p>`}
    <div class="two"><button class="btn" data-do="copy" data-k="${k}" data-n="${n}">WhatsApp list</button><button class="btn" data-do="preview" data-k="${k}" data-n="${n}" ${left.length === all.length ? 'disabled' : ''}>What students see</button></div>
    ${k === 'departure' && n < T.departure.length - 1 ? `<button class="btn" data-do="cancel" data-n="${n}">Cancel this departure</button>` : ''}</div>`}</section></div>`}`;
}
function payments() {
  const on = tab.pay ?? 'check', due = S.filter((s) => s.paid === 'bad' && !s.gone).sort((a, b) => a.due - b.due), out = OUT.reduce((x, r) => x + r[1], 0);
  const body = {
    check: () => (PAYS.length ? `<div class="grid">${PAYS.map((p, i) => { const s = S[p.s]; return `<div class="card"><div class="top"><div><h3>${s.name}</h3><small>${p.when}</small></div><span class="pill">${p.how === 'bank' ? 'Bank' : 'Cash'}</span></div><p class="sum">${rs(s.fee)}</p>${p.how === 'bank' ? `<p>Bank number <b>${p.ref}</b></p>` : `<p>Says they gave it to <b>${p.how}</b>${p.call ? '. The office agreed by phone first.' : ''}</p>`}
      ${p.same ? `<p class="warn bad">This bank number was already used for ${p.same}. It can’t be counted twice.</p>` : ''}<div class="two"><button class="btn gold" data-do="accept" data-i="${i}" ${p.same ? 'disabled' : ''}>Accept</button><button class="btn" data-do="return" data-i="${i}">Send back</button></div></div>`; }).join('')}</div>` : '<div class="card empty"><b>All payments are checked</b>New ones show up here.</div>'),
    unpaid: () => `<div class="top"><p class="mute">${many(due.length, 'student')}, ${rs(due.reduce((x, s) => x + s.fee, 0))}</p><button class="btn" data-do="remind">Remind them all</button></div><div class="card list">${due.map((s) => `<button class="row" data-person="${s.i}"><span><b>${s.name}</b><small>Pay by ${s.due} January</small></span><b class="num">${rs(s.fee)}</b></button>`).join('')}</div>`,
    cash: () => `<div class="card"><p class="mute">Cash not handed in yet</p><p class="sum">${rs(cashHeld())}</p></div><div class="card list">${Object.entries(CASH).map(([n, c]) => `<div class="row"><span><b>${n}</b><small>${rs(c)}</small></span><button class="btn slim" data-do="handin" data-n="${esc(n)}" ${c ? '' : 'disabled'}>Handed in</button></div>`).join('')}</div>`,
    money: () => `<div class="split"><div class="card"><h3>Received in January</h3><p class="sum">${rs(IN.bank + IN.cash)}</p><dl><div><dt>Bank</dt><dd>${rs(IN.bank)}</dd></div><div><dt>Cash</dt><dd>${rs(IN.cash)}</dd></div></dl></div>
      <div class="card"><h3>Spent in January</h3><p class="sum">${rs(out)}</p><dl>${OUT.map(([n, c]) => `<div><dt>${esc(n)}</dt><dd>${rs(c)}</dd></div>`).join('')}</dl><button class="btn" data-do="expense">Add an expense</button></div></div>
      <div class="card"><div class="top"><h3>Left: ${rs(IN.bank + IN.cash - out)}</h3><button class="btn" data-do="report">Sunday report</button></div></div>`,
  };
  return seg('pay', [['check', `To check (${PAYS.length})`], ['unpaid', 'Not paid'], ['cash', 'Cash'], ['money', 'Money']], on) + body[on]();
}
const found = () => { const q = find.trim().toLowerCase(), l = S.filter((s) => !s.gone && `${s.name} ${UNI[s.uni][0]} ${s.stop} ${AREAS[s.area]}`.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  return l.slice(0, 30).map((s) => `<button class="row" data-person="${s.i}"><span><b>${s.name}</b><small>${s.stop}, ${UNI[s.uni][0]}</small></span>${role === 'Operations' ? '<span></span>' : pill(PAID[s.paid])}</button>`).join('') + (l.length > 30 ? `<p class="mute" style="padding:12px 0">${l.length - 30} more. Type a name to find them.</p>` : '') || '<div class="empty"><b>Nobody found</b>Try part of the name.</div>'; };
function students() {
  const on = role === 'Finance' ? 'all' : tab.stu ?? (NEW.length ? 'new' : 'all');
  const body = {
    all: () => `<input type="search" id="find" placeholder="Name, stop or university" aria-label="Find a student" value="${esc(find)}"><div class="card list" id="found">${found()}</div>`,
    new: () => (NEW.length ? `<div class="grid">${NEW.map((s, i) => `<div class="card"><div><h3>${s.name}</h3><small>${UNI[s.uni][0]}. ${s.when}</small></div>${role === 'Admin' ? '<div class="photos"><i>Photo</i><i>CNIC front</i><i>CNIC back</i></div>' : '<p class="mute">Only the Admin login sees the CNIC photos.</p>'}<button class="btn gold" data-do="approve" data-i="${i}">Check and approve</button></div>`).join('')}</div>` : '<div class="card empty"><b>Nobody is waiting</b>New students show up here.</div>'),
    ask: () => (ASK.length ? `<div class="grid">${ASK.map((r, i) => `<div class="card"><h3>${S[r.s].name}</h3><p>${r.text}</p><div class="two"><button class="btn gold" data-do="allow" data-i="${i}">${r.kind === 'late' ? 'Allow' : 'Approve'}</button><button class="btn" data-do="refuse" data-i="${i}">Refuse</button></div></div>`).join('')}</div>` : '<div class="card empty"><b>No requests</b>Late changes and students who want to leave show up here.</div>'),
  };
  return (role === 'Finance' ? '' : seg('stu', [['all', 'Find'], ['new', `New (${NEW.length})`], ['ask', `Requests (${ASK.length})`]], on)) + body[on]();
}
const messages = () => `<div class="split"><div class="card"><h3>Message to every student</h3><textarea id="msg" rows="5" aria-label="Message" placeholder="Write here"></textarea><button class="btn gold" data-do="msg">Send as an app alert</button><button class="btn" data-do="msgcopy">Copy for the WhatsApp group</button></div>
  <div class="card"><h3>Ready messages</h3><div class="pick">${['No vans tomorrow. It is a holiday.', 'Departure times have changed. Please check the app.', 'Please pay your monthly fee.'].map((m) => `<button class="btn" style="text-align:left" data-fill="${m}">${m}</button>`).join('')}</div><p class="mute">For one late van, open that van and press Running late. Only its students get the alert.</p></div></div>`;
function settings() {
  const on = tab.set ?? 'dep', shift = tab.shift ?? 1;
  const body = {
    dep: () => `<div class="card"><h3>Saved sets</h3><div class="pick">${SETS.map((x, i) => `<div class="row" style="min-height:0"><span><b>${esc(x.name)}</b><small>${many(x.times.length, 'departure')}</small></span>${x.name === using ? '<span class="pill good">In use</span>' : `<button class="btn slim" data-do="use" data-i="${i}">Use this set</button>`}</div>`).join('')}</div></div>
      <div class="card list">${T.departure.map((t, n) => `<button class="row time" style="grid-template-columns:104px 1fr auto" data-do="time" data-k="departure" data-n="${n}"><time>${t.time}</time><small>Voting closes ${t.close}</small><b style="color:var(--blue)">Change</b></button>`).join('')}</div><div class="two"><button class="btn" data-do="time" data-k="departure" data-n="-1">Add a departure</button><button class="btn" data-do="saveset">Save as a set</button></div>`,
    arr: () => `<div class="card list">${T.arrival.map((t, n) => `<button class="row time" style="grid-template-columns:104px 1fr auto" data-do="time" data-k="arrival" data-n="${n}"><time>${t.time}</time><small>${t.name}. Voting closes ${t.close} the day before</small><b style="color:var(--blue)">Change</b></button>`).join('')}</div>`,
    stops: () => `${seg('shift', ['1st', '2nd', '3rd', '4th'].map((t, i) => [i, `${t} shift`]), shift)}${+shift === 0 ? '<p class="warn do">The morning stop list is still missing. Only Qaiser Karyana’s time is known.</p>' : ''}<div class="card list">${STOPS[shift].map((x, i) => `<button class="row time" style="grid-template-columns:104px 1fr auto" data-do="stop" data-i="${i}"><time>${x.time || 'Not set'}</time><span><b>${esc(x.name)}</b><small>${AREAS[x.area]}</small></span><b style="color:var(--blue)">Change</b></button>`).join('')}</div><button class="btn" data-do="stop" data-i="-1">Add a stop</button>`,
    vans: () => `<div class="grid">${VANS.map((v) => `<div class="card"><div class="top"><span class="plate">${esc(v.id)}</span>${v.off ? '<span class="pill bad">Not running today</span>' : `<b>${v.seats} seats</b>`}</div><p>${esc(v.type)}, ${esc(v.driver)}</p><button class="btn slim" data-do="van" data-id="${esc(v.id)}">Change</button></div>`).join('')}</div><button class="btn" data-do="van" data-id="">Add a van</button>`,
  };
  return seg('set', [['dep', 'Departures'], ['arr', 'Arrivals'], ['stops', 'Stops'], ['vans', 'Vans']], on) + body[on]();
}
const VIEW = { departures: list('departure'), arrivals: list('arrival'), payments, students, messages, settings };

/* ---- Drawing. The address holds the page, so the Back button works. ---- */
function where() { const [p, n] = location.hash.slice(1).split('-'); return (p === 'departure' || p === 'arrival') && T[p][n - 1] && MAY[role].includes(`${p}s`) ? [p, n - 1] : MAY[role].includes(p) ? [p] : ['']; }
function draw() {
  const [p, n] = where(), open = [...document.querySelectorAll('details[open]')].map((d) => d.dataset.id), main = `${p}${n === undefined || p.endsWith('s') ? '' : 's'}`;
  $('#title').textContent = p ? PAGES[main] : 'Eagles Elite office'; $('#back').hidden = !p; $('header img').hidden = !!p;
  $('#nav').innerHTML = p ? MAY[role].map((x) => `<button data-go="${x}" ${x === main ? 'aria-current="page"' : ''}>${PAGES[x]}</button>`).join('') : '';
  $('#page').innerHTML = !p ? home() : n === undefined ? VIEW[p]() : onTrip(p, n);
  document.querySelectorAll('details').forEach((d) => { d.open = open.includes(d.dataset.id); });
}
const go = (p) => { if (location.hash.slice(1) === p) draw(); else location.hash = p; };
const reach = (k, n) => many(riders(k, n).length, 'student');
const copy = (title, text) => sheet(`<h2>${title}</h2><pre id="text">${esc(text)}</pre><button class="btn gold" data-do="copytext">Copy</button>${close}`);
const toClip = (t) => (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => say('Copied. Paste it in WhatsApp.'), () => say('Your browser didn’t allow copying.'));
function person(s) {
  const pay = role !== 'Operations';
  sheet(`<div class="top"><h2>${s.name}</h2>${pay ? pill(PAID[s.paid]) : ''}</div><dl><div><dt>Phone</dt><dd>03XX XXXXXXX</dd></div><div><dt>Parent’s phone</dt><dd>03XX XXXXXXX</dd></div><div><dt>Stop</dt><dd>${esc(s.stop)}, ${stopTime(s) || 'time not set'}</dd></div><div><dt>University</dt><dd>${UNI[s.uni][0]}</dd></div>${pay ? `<div><dt>Monthly fee</dt><dd>${rs(s.fee)}${s.ac ? ' (with PKR 500 for AC)' : ''}</dd></div><div><dt>Paid before</dt><dd>4 December, bank<br>5 November, cash</dd></div>` : ''}</dl>
  ${role === 'Admin' ? '<div class="photos"><i>Photo</i><i>CNIC front</i><i>CNIC back</i></div>' : ''}${pay ? `<div class="two">${s.paid === 'bad' ? `<button class="btn gold" data-do="paid" data-i="${s.i}">Record a payment</button>` : ''}<button class="btn" data-do="fee" data-i="${s.i}">Change the fee</button></div>` : ''}${close}`);
}
const option = (l, on) => l.map((x) => `<option ${x === on ? 'selected' : ''}>${esc(x)}</option>`).join('');
const DO = {
  close: () => box.close(),
  copytext: () => toClip($('#text').textContent),
  summary({ k }) {
    const lines = T[k].map((t, n) => { const tr = trip(k, n); if (!riders(k, n).length) return ''; return `${t.name ?? `${t.time} departure`}\n${tr.vans.map((id) => { const l = inVan(id, k, n), by = {}; l.forEach((s) => { const u = UNI[s.uni][1]; by[u] = (by[u] ?? 0) + 1; }); return `${id}  ${l.length}  (${Object.entries(by).sort().map((x) => x.join(' ')).join(', ')})`; }).join('\n') || 'Vans not chosen yet'}${noVan(k, n).length && tr.vans.length ? `\nNo van yet  ${noVan(k, n).length}` : ''}`; }).filter(Boolean);
    copy('Van summary', `${DAYS[day].replace(/^\w+, /, '')}\n\n${lines.join('\n\n')}\n\nTotal: ${T[k].reduce((x, _, n) => x + riders(k, n).length, 0)}`);
  },
  copy({ k, n }) {
    n = +n; const t = trip(k, n);
    copy('List for WhatsApp', `${T[k][n].time} ${k}, ${DAYS[day].replace(/^\w+, /, '')}\n\n${[...t.vans, undefined].map((id) => { const l = id ? inVan(id, k, n) : noVan(k, n); if (!l.length) return ''; return `${id ? `Van ${id}, ${van(id).type}, ${van(id).driver} (${l.length})` : `No van yet (${l.length})`}\n${k === 'arrival' ? STOPS[n].map((x) => { const w = l.filter((s) => s.stop === x.name); return w.length ? `${x.time ? clock(mins(x.time) + (t.late[id] || 0)) : 'Time not set'} ${x.name}: ${w.map((s) => s.name).join(', ')}` : ''; }).filter(Boolean).join('\n') : l.map((s) => s.name).join(', ')}`; }).filter(Boolean).join('\n\n')}`);
  },
  send({ k, n }) { const t = trip(k, +n); t.sent = true; t.changed = false; done(`${reach(k, +n)} got an alert with their van.`); },
  preview({ k, n }) {
    n = +n; const t = trip(k, n), s = riders(k, n).find((x) => vanOf(x, t)), id = vanOf(s, t), v = van(id), at = stopTime(s);
    sheet(`<h2>What ${s.name} sees</h2><div class="ride"><b>${DAYS[day]}</b><span>Your van</span><span><span class="plate" style="font-size:30px">${id}</span></span><span>${v.type}, ${v.driver}</span><b style="font-size:21px">${k === 'arrival' ? `${s.stop}, ${at ? clock(mins(at) + (t.late[id] || 0)) : 'time not set'}` : `Leaves at ${T[k][n].time}`}</b>${k === 'departure' ? `<span>${t.road[id] ?? 'Margalla Road'}, to ${AREAS[s.area]}</span>` : ''}${t.late[id] ? `<b>Running ${t.late[id]} minutes late</b>` : ''}</div><p class="mute">No other vans and no other students’ names are shown.</p>${close}`);
  },
  cancel({ n }) { n = +n; let m = n + 1; while (T.departure[m]?.cancelled) m++; sheet(`<h2>Cancel the ${T.departure[n].time} departure?</h2><p>${reach('departure', n)} will move to <b>${T.departure[m].time}</b> for ${day ? 'tomorrow' : 'today'} and get an alert. You then choose their van there.</p><div class="two"><button class="btn gold" data-do="cancelled" data-n="${n}" data-m="${m}">Cancel it</button><button class="btn" data-do="close">Keep it</button></div>`); },
  cancelled({ n, m }) { const l = riders('departure', +n); l.forEach((s) => { moved[`${day}-${s.i}`] = +m; }); trips[key('departure', +n)] = undefined; const t = trip('departure', +m); if (t.sent) t.changed = true; t.sent = false; if (!day) T.departure[n].cancelled = true; done(`${many(l.length, 'student')} moved to ${T.departure[m].time}.`); },
  late({ k, n, id }) { sheet(`<h2>Van ${id} is running late</h2><p class="mute">${k === 'arrival' ? 'Every stop of this van moves by the same minutes.' : 'The leaving time moves.'} Only its ${many(inVan(id, k, +n).length, 'student')} get an alert.</p><div class="pick">${[10, 15, 20, 30].map((m) => `<button class="btn" data-do="lateby" data-k="${k}" data-n="${n}" data-id="${id}" data-m="${m}">${m} minutes</button>`).join('')}${trip(k, +n).late[id] ? `<button class="btn" data-do="lateby" data-k="${k}" data-n="${n}" data-id="${id}" data-m="0">Back on time</button>` : ''}</div>${close}`); },
  lateby({ k, n, id, m }) { trip(k, +n).late[id] = +m; done(`${many(inVan(id, k, +n).length, 'student')} got an alert.`); },
  swap({ k, n, id }) { n = +n; const c = inVan(id, k, n).length; sheet(`<h2>Change van ${id}</h2><p class="mute">All ${c} of its students move to the van you pick.</p><div class="pick">${VANS.filter((v) => v.id !== id && !v.off && busy(v.id, k, n) < 0).map((v) => { const f = v.seats - inVan(v.id, k, n).length; return `<button class="btn" data-do="swapped" data-k="${k}" data-n="${n}" data-id="${id}" data-to="${v.id}">${v.id}, ${v.type}, ${f >= c ? `${f} free seats` : `${c - f} too few seats`}</button>`; }).join('')}</div>${close}`); },
  swapped({ k, n, id, to }) { n = +n; const was = trip(k, n).sent; put(inVan(id, k, n), k, n, to); done(was ? `Moved to ${to}. Press Send so students see it.` : `Moved to ${to}.`); },
  accept({ i }) { const [p] = PAYS.splice(i, 1), s = S[p.s]; s.paid = 'good'; if (p.how === 'bank') IN.bank += s.fee; else { IN.cash += s.fee; CASH[p.how] = (CASH[p.how] ?? 0) + s.fee; } done(`Accepted. ${s.name} gets an alert.`); },
  return({ i }) { sheet(`<h2>What’s wrong with it?</h2><p class="mute">${S[PAYS[i].s].name} sees this and can send it again.</p><div class="pick">${['The picture isn’t clear', 'The amount is different', 'We didn’t receive it', 'This was already counted'].map((r) => `<button class="btn" data-do="returned" data-i="${i}">${r}</button>`).join('')}</div>${close}`); },
  returned({ i }) { const [p] = PAYS.splice(i, 1); S[p.s].paid = 'bad'; done(`Sent back to ${S[p.s].name}.`); },
  remind: () => say('Everyone on this list got a reminder.'),
  handin({ n }) { const c = CASH[n]; CASH[n] = 0; done(`${rs(c)} from ${n} is handed in.`); },
  expense: () => sheet(`<h2>Add an expense</h2><label>What for<select id="ex">${option([...OUT.map((x) => x[0]), 'Something else'])}</select></label><label>Amount in PKR<input id="exn" type="number" min="1" inputmode="numeric"></label><button class="btn gold" data-do="spent">Add</button>${close}`),
  spent() { const c = +$('#exn').value, w = $('#ex').value; if (!(c > 0)) return say('Write the amount first.'); const r = OUT.find((x) => x[0] === w); if (r) r[1] += c; else OUT.push([w, c]); done('Added.'); },
  report() { const out = OUT.reduce((x, r) => x + r[1], 0), n = (k) => S.filter((s) => s.paid === k && !s.gone).length; copy('Sunday report', `Report to Sunday 10 January\n\nFees\nPaid: ${n('good')} students\nNot paid: ${n('bad')} students\nTo check: ${n('wait')}\n\nReceived: ${rs(IN.bank + IN.cash)}\nBank ${rs(IN.bank)}, cash ${rs(IN.cash)}\nCash not handed in: ${rs(cashHeld())}\n\nSpent: ${rs(out)}\n${OUT.map(([w, c]) => `${w}: ${rs(c)}`).join('\n')}\n\nLeft: ${rs(IN.bank + IN.cash - out)}`); },
  paid({ i }) { const s = S[i]; sheet(`<h2>${s.name} paid ${rs(s.fee)}</h2><label>Who took it?<select id="took">${option(['Bank', ...Object.keys(CASH)])}</select></label><button class="btn gold" data-do="paidok" data-i="${i}">Save</button>${close}`); },
  paidok({ i }) { const s = S[i], w = $('#took').value; s.paid = 'good'; if (w === 'Bank') IN.bank += s.fee; else { IN.cash += s.fee; CASH[w] += s.fee; } done(`${s.name} is marked as paid.`); },
  fee({ i }) { sheet(`<h2>${S[i].name}’s fee</h2><label>PKR a month<input id="fee" type="number" min="0" inputmode="numeric" value="${S[i].fee}"></label><p class="mute">For example, less for brothers and sisters.</p><button class="btn gold" data-do="feeok" data-i="${i}">Save</button>${close}`); },
  feeok({ i }) { const c = +$('#fee').value; if (!(c > 0)) return say('Write the fee first.'); S[i].fee = c; done('Saved.'); },
  approve({ i }) { sheet(`<h2>Approve ${NEW[i].name}</h2><label>Shift<select id="nshift">${option(T.arrival.map((t) => `${t.name}, ${t.time}`), '')}</select></label><label>Stop<select id="nstop">${option(STOPS[0].map((x) => x.name))}</select></label><label>Fee in PKR a month<input id="nfee" type="number" min="1" inputmode="numeric" value="${FEE}"></label><button class="btn gold" data-do="approved" data-i="${i}">Approve</button><button class="btn" data-do="sentback" data-i="${i}">Ask for new photos</button>${close}`); },
  approved({ i }) { const a = $('#nshift').selectedIndex, x = STOPS[a].find((q) => q.name === $('#nstop').value), [s] = NEW.splice(i, 1); S.push({ i: S.length, name: s.name, uni: s.uni, a, stop: x.name, area: x.area, d: Math.min(T.departure.length - 1, a + 1), fee: +$('#nfee').value || FEE, paid: 'bad', due: 11 }); done(`${s.name} is approved and gets an alert.`); },
  sentback({ i }) { const [s] = NEW.splice(i, 1); done(`${s.name} is asked for new photos.`); },
  allow({ i }) { const [r] = ASK.splice(i, 1), s = S[r.s]; if (r.kind === 'late') { moved[`0-${s.i}`] = Math.min(3, T.departure.length - 1); done(`${s.name} now goes at ${T.departure[Math.min(3, T.departure.length - 1)].time}. Choose their van there.`); } else { s.gone = true; done(`${s.name} has left the service. Their login is closed.`); } },
  refuse({ i }) { const [r] = ASK.splice(i, 1); done(`${S[r.s].name} is told no.`); },
  msg() { if (!$('#msg').value.trim()) return say('Write the message first.'); $('#msg').value = ''; say(`Sent to ${S.filter((s) => !s.gone).length} students.`); },
  msgcopy() { const t = $('#msg').value.trim(); if (t) toClip(t); else say('Write the message first.'); },
  use({ i }) { const x = SETS[i]; sheet(`<h2>Use “${esc(x.name)}”?</h2><p>${x.times.map((t) => t.time).join(', ')}</p><p class="mute">These show in the student app from tomorrow. Everyone gets an alert, and picks again if their usual time is not in this set.</p><div class="two"><button class="btn gold" data-do="used" data-i="${i}">Use it</button><button class="btn" data-do="close">Not now</button></div>`); },
  used({ i }) { using = SETS[i].name; T.departure = SETS[i].times.map((t) => ({ ...t })); moved = {}; Object.keys(trips).filter((k) => k.startsWith('departure')).forEach((k) => delete trips[k]); S.forEach((s) => { s.d = Math.min(T.departure.length - 1, s.d0 ??= s.d); }); done(`${using} is in use. Students got an alert.`); },
  saveset: () => sheet(`<h2>Save these times as a set</h2><label>Name<input id="setname" maxlength="30" placeholder="For example Exam week"></label><button class="btn gold" data-do="setsaved">Save</button>${close}`),
  setsaved() { const n = $('#setname').value.trim(); if (!n) return say('Write a name first.'); SETS = SETS.filter((x) => x.name !== n); SETS.push({ name: n, times: T.departure.map(({ time, close: c }) => ({ time, close: c })) }); using = n; done('Saved. Use it again any week.'); },
  time({ k, n }) { const t = T[k][n] ?? { time: '6:30 PM', close: '3:00 PM' }; sheet(`<h2>${T[k][n] ? 'Change this time' : 'Add a departure'}</h2><label>${k === 'arrival' ? 'Reaches the university' : 'Leaves at'}<input id="tt" type="time" value="${to24(t.time)}"></label><label>Voting closes${k === 'arrival' ? ', the day before' : ''}<input id="tc" type="time" value="${to24(t.close)}"></label><button class="btn gold" data-do="timeok" data-k="${k}" data-n="${n}">Save</button>${close}`); },
  timeok({ k, n }) {
    const v = $('#tt').value, c = $('#tc').value; if (!v || !c) return say('Set both times first.');
    if (k === 'departure' && c >= v) return say('Voting must close before the van leaves.');
    if (T[k].some((t, i) => i !== +n && t.time === from24(v))) return say('That time is already on the list.');
    if (n < 0) { T[k].push({ time: from24(v), close: from24(c) }); } else Object.assign(T[k][n], { time: from24(v), close: from24(c) });
    const old = [...T[k]]; if (k === 'departure') T[k].sort((a, b) => mins(a.time) - mins(b.time));
    if (k === 'departure') { const at = old.map((t) => T[k].indexOf(t)), was = trips; S.forEach((s) => { s.d = at[s.d]; delete s.d0; }); Object.keys(moved).forEach((x) => { moved[x] = at[moved[x]]; }); trips = {}; Object.entries(was).forEach(([x, y]) => { const [a, d, i] = x.split('-'); trips[a === k ? key(a, at[i], d) : x] = y; }); using = 'your own times'; }
    done('Saved. Students got an alert.');
  },
  stop({ i }) { const x = STOPS[tab.shift ?? 1][i] ?? { name: '', area: 1, time: '' }; sheet(`<h2>${x.name ? esc(x.name) : 'Add a stop'}</h2>${x.name ? '' : '<label>Name<input id="sname" maxlength="60"></label>'}<label>Area<select id="sarea">${option(AREAS, AREAS[x.area])}</select></label><label>Van reaches it at<input id="stime" type="time" value="${x.time ? to24(x.time) : ''}"></label><button class="btn gold" data-do="stopok" data-i="${i}">Save</button>${close}`); },
  stopok({ i }) { const l = STOPS[tab.shift ?? 1], area = $('#sarea').selectedIndex, v = $('#stime').value, time = v ? from24(v) : ''; if (i < 0) { const name = $('#sname').value.trim(); if (!name) return say('Write the name first.'); l.push({ name, area, time }); } else { Object.assign(l[i], { area, time }); S.forEach((s) => { if (s.a === +(tab.shift ?? 1) && s.stop === l[i].name) s.area = area; }); } l.sort((a, b) => (a.time ? mins(a.time) : 9999) - (b.time ? mins(b.time) : 9999)); done('Saved.'); },
  van({ id }) { const v = van(id) ?? { id: '', type: 'Hiace', seats: 17, driver: '', phone: '' }; sheet(`<h2>${id ? `Van ${esc(id)}` : 'Add a van'}</h2>${id ? '' : '<label>Number<input id="vid" maxlength="8"></label>'}<label>Type<input id="vtype" maxlength="30" value="${esc(v.type)}"></label><label>Seats for students<input id="vseats" type="number" min="1" max="60" value="${v.seats}"></label><label>Driver<input id="vdriver" maxlength="40" value="${esc(v.driver)}"></label><label>Driver’s phone<input id="vphone" type="tel" value="${esc(v.phone)}"></label><button class="btn gold" data-do="vanok" data-id="${esc(id)}">Save</button>${id ? `<button class="btn" data-do="vanoff" data-id="${esc(id)}">${v.off ? 'Running again' : 'Not running today'}</button>` : ''}${close}`); },
  vanok({ id }) { const n = id || $('#vid').value.trim(), seats = +$('#vseats').value; if (!n) return say('Write the number first.'); if (!id && van(n)) return say('That van is already on the list.'); if (!(seats > 0)) return say('Write the seats first.'); const x = { type: $('#vtype').value.trim(), seats, driver: $('#vdriver').value.trim() || 'No driver yet', phone: $('#vphone').value.trim() }; if (id) Object.assign(van(id), x); else VANS.push({ id: n, off: false, ...x }); done('Saved.'); },
  vanoff({ id }) { const v = van(id); v.off = !v.off; done(v.off ? `${id} can’t be chosen until you turn it on again.` : `${id} is running again.`); },
};
document.addEventListener('click', (e) => {
  if (e.target === box) return box.close();
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
  if (b.id === 'back') { const [p, n] = where(); go(n === undefined ? '' : `${p}s`); }
  else if (d.go) { if (!location.hash && d.go === 'arrivals') day = 1; if (!location.hash && d.go === 'departures') day = 0; go(d.go); }
  else if (d.tab) { if (d.tab === 'day') day = +d.v; else tab[d.tab] = d.v; draw(); }
  else if (d.person) person(S[d.person]);
  else if (d.fill) { $('#msg').value = d.fill; $('#msg').focus(); }
  else if (d.do) DO[d.do](d);
});
document.addEventListener('change', (e) => {
  const x = e.target, d = x.dataset;
  if (x.id === 'role') { role = x.value; tab = {}; if (location.hash) go(''); else draw(); }
  else if (x.id === 'nshift') $('#nstop').innerHTML = option(STOPS[x.selectedIndex].map((q) => q.name));
  else if (d.road) { const [n, id] = d.road.split('-'); trip('departure', +n).road[id] = x.value; }
  else if (d.group || d.kid) {
    const [k, n, ...r] = (d.group ?? d.kid).split('-'), who = r.join('-'), l = d.kid ? [S[who]] : riders(k, +n).filter((s) => (s.stop === who || AREAS[s.area] === who));
    put(l, k, +n, x.value); const at = scrollY; draw(); scrollTo(0, at); $(`[data-${d.kid ? 'kid' : 'group'}="${CSS.escape(d.group ?? d.kid)}"]`)?.focus({ preventScroll: true });
  }
});
document.addEventListener('input', (e) => { if (e.target.id === 'find') { find = e.target.value; $('#found').innerHTML = found(); } });
addEventListener('hashchange', () => { box.close(); draw(); scrollTo(0, 0); });
draw();
}
