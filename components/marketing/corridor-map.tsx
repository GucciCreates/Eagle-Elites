'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Emblem } from '@/components/brand/logo';
import { Eyebrow } from '@/components/marketing/sections';
import Icon from '@/components/ui/icons';
import { whatsappLink } from '@/lib/brand';
import { savePickedRoute } from '@/lib/onboarding/picked-route';
import { campusHubs, CORRIDOR_FILTERS, CORRIDORS, stopAnswer, type CampusHub, type CorridorStop, type StopAnswer } from '@/lib/public/corridors';
import type { LandingData } from '@/lib/public/landing-data';
import { seatBadge } from '@/lib/public/seats';
import { formatTime12 } from '@/lib/time-options';

/* The drawing, in its own units; buttons and words sit over it in per cent. */
const W = 1200;
const H = 500;
const LINE_Y = { a: 130, b: 270, c: 410 } as const;
const STOP_X = [78, 205, 332, 459];
const TRUNK = { from: 640, to: 860, y: 270 };
const HUB_X = 985;

const left = (x: number) => `${(x / W) * 100}%`;
const top = (y: number) => `${(y / H) * 100}%`;

type Point = [x: number, y: number];

/** A line through the points with every corner rounded, like a metro map. */
function metroPath(points: Point[], radius = 26) {
  const toward = ([x, y]: Point, [toX, toY]: Point) => {
    const length = Math.hypot(toX - x, toY - y);
    const step = Math.min(radius, length / 2) / length;
    return `${Math.round(x + (toX - x) * step)} ${Math.round(y + (toY - y) * step)}`;
  };
  const corners = points.slice(1, -1).map((corner, i) => `L${toward(corner, points[i])}Q${corner.join(' ')} ${toward(corner, points[i + 2])}`);
  return `M${points[0].join(' ')}${corners.join('')}L${points[points.length - 1].join(' ')}`;
}

/** A corridor's line into the shared road. */
const corridorPath = (y: number) => metroPath(y === TRUNK.y ? [[STOP_X[0], y], [TRUNK.from, y]] : [[STOP_X[0], y], [518, y], [604, TRUNK.y], [TRUNK.from, TRUNK.y]]);

/** From the shared road out to one campus. */
const branchPath = (y: number) => metroPath(Math.abs(y - TRUNK.y) < 4 ? [[TRUNK.to, y], [HUB_X, y]] : [[TRUNK.to, TRUNK.y], [TRUNK.to + 28, TRUNK.y], [HUB_X - 36, y], [HUB_X, y]]);

/**
 * "From your sector gate straight to campus": our corridors as a metro map.
 * Pick a campus on the right and a stop on the left to see its morning times
 * and seats. Computers get the drawing; phones and tablets get one card per
 * corridor, side by side, so names never run into each other.
 */
export default function CorridorMap({
  routes,
  pickupZones,
  pickupStops,
  institutions,
  className = '',
}: Pick<LandingData, 'routes' | 'pickupZones' | 'pickupStops' | 'institutions'> & { className?: string }) {
  const hubs = campusHubs(institutions, routes);
  const [filterId, setFilterId] = useState('all');
  const [campus, setCampus] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);

  const filter = CORRIDOR_FILTERS.find((item) => item.id === filterId) ?? CORRIDOR_FILTERS[0];
  const lit = (stop: CorridorStop) => !filter.stops || filter.stops.includes(stop.id);
  const stop = CORRIDORS.flatMap((corridor) => corridor.stops).find((item) => item.id === openId) ?? null;
  const chosen = hubs.find((hub) => hub.name === campus) ?? null;
  const answer = stop && stopAnswer(stop, chosen, { zones: pickupZones, stops: pickupStops, hubs });
  // The campus whose branch is bright: the one chosen, or the one the open stop is served for.
  const hub = chosen ?? answer?.hub ?? null;

  useEffect(() => {
    if (!openId) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpenId(null);
      // Back to the stop that was open, whichever of the two layouts is on screen.
      for (const button of root.current?.querySelectorAll<HTMLElement>(`[data-stop="${openId}"]`) ?? []) if (button.offsetParent) button.focus();
    };
    const away = (event: PointerEvent) => {
      if (!(event.target as Element).closest('[data-corridors]')) setOpenId(null);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', away);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', away);
    };
  }, [openId]);

  const pickFilter = (id: string) => {
    setFilterId(id);
    setOpenId(null);
  };
  const card = stop && answer && <StopCard key={stop.id} stop={stop} answer={answer} onCampus={setCampus} onClose={() => setOpenId(null)} />;

  return (
    <section ref={root} id="corridors" aria-labelledby="corridors-title" className={`scroll-mt-20 px-5 py-12 sm:px-8 sm:py-16 ${className}`}>
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div className="ee-reveal">
            <Eyebrow>Route network · 3 cities connected</Eyebrow>
            <h2 id="corridors-title" className="ee-display mt-3 text-balance text-[2rem] text-white sm:text-[2.5rem] xl:text-[2.3rem]">From your sector gate straight to campus.</h2>
          </div>
          <div role="group" aria-label="Show a corridor" className="ee-no-bar -mx-5 flex max-w-[100vw] gap-2 overflow-x-auto px-5 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {CORRIDOR_FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === filter.id}
                onClick={() => pickFilter(item.id)}
                className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 text-[14px] font-medium transition lg:min-h-10 ${item.id === filter.id ? 'border-yellow-400 bg-yellow-400 text-[#15110a]' : 'border-white/14 bg-[#121821] text-zinc-200 hover:border-white/35'}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Computers: the drawing */}
        <div data-corridors className="ee-corridors relative mt-8 hidden rounded-2xl border border-white/12 bg-[#0b1018] lg:block">
          <MapBadge className="absolute left-5 top-4" />
          <div className="relative" style={{ aspectRatio: `${W} / ${H}` }}>
            <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" className="absolute inset-0 h-full w-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
              {CORRIDORS.map((corridor) => (
                <g key={corridor.id} className="transition-opacity duration-300" opacity={corridor.stops.some(lit) ? 1 : 0.2}>
                  <path d={corridorPath(LINE_Y[corridor.id])} stroke="#e8bb40" strokeOpacity="0.18" strokeWidth="11" />
                  <path d={corridorPath(LINE_Y[corridor.id])} stroke="#e8bb40" strokeWidth="3.5" />
                </g>
              ))}
              {hubs.map((item, i) => {
                const on = hub?.name === item.name;
                return (
                  <g key={item.name}>
                    {on && <path d={branchPath(hubY(i, hubs.length))} stroke="#e8bb40" strokeOpacity="0.2" strokeWidth="11" />}
                    <path d={branchPath(hubY(i, hubs.length))} stroke={on ? '#e8bb40' : '#7d6527'} strokeWidth="3.5" className="transition-[stroke] duration-300" />
                  </g>
                );
              })}
              <path d={`M${TRUNK.from} ${TRUNK.y}H${TRUNK.to}`} stroke="#e8bb40" strokeOpacity="0.24" strokeWidth="22" />
              <path d={`M${TRUNK.from} ${TRUNK.y}H${TRUNK.to}`} stroke="#e8bb40" strokeWidth="11" />
              <path d={`M${TRUNK.from} ${TRUNK.y}H${TRUNK.to}`} stroke="#fbe29a" strokeWidth="4" />
            </svg>

            <p className="absolute -translate-x-1/2 whitespace-nowrap text-[13.5px] text-zinc-300" style={{ left: left((TRUNK.from + TRUNK.to) / 2), top: top(TRUNK.y + 18) }}>Srinagar Highway / GT Road</p>

            {CORRIDORS.map((corridor) => (
              <div key={corridor.id}>
                <p className="ee-mono absolute whitespace-nowrap text-[12.5px] uppercase tracking-[0.03em] text-yellow-300" style={{ left: left(STOP_X[0] - 12), top: top(LINE_Y[corridor.id] - 42) }}>
                  Corridor {corridor.id} · {corridor.title}
                </p>
                {corridor.stops.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    data-stop={item.id}
                    aria-expanded={openId === item.id}
                    onClick={() => setOpenId(item.id)}
                    onPointerEnter={(event) => event.pointerType === 'mouse' && setOpenId(item.id)}
                    className={`group absolute flex w-[7.2rem] -translate-x-1/2 -translate-y-[1.375rem] flex-col items-center text-center transition-opacity ${lit(item) ? '' : 'opacity-40 hover:opacity-100'}`}
                    style={{ left: left(STOP_X[i]), top: top(LINE_Y[corridor.id]) }}
                  >
                    <span className="grid h-11 w-11 place-items-center">
                      <span className={`h-[1.05rem] w-[1.05rem] rounded-full border-[3px] border-[#e8bb40] bg-[#fbe29a] transition group-hover:scale-125 ${openId === item.id ? 'scale-110 shadow-[0_0_0_4px_#0b1018,0_0_0_6px_#e8bb40,0_0_20px_4px_rgba(232,187,64,0.5)]' : 'shadow-[0_0_12px_rgba(232,187,64,0.55)]'}`} />
                    </span>
                    <span className={`-mt-1 text-[13px] leading-[1.15] ${openId === item.id ? 'font-semibold text-white' : 'text-zinc-300 group-hover:text-white'}`}>{item.label}</span>
                  </button>
                ))}
              </div>
            ))}

            <ul aria-label="Campuses">
              {hubs.map((item, i) => (
                <li key={item.name} className="absolute -translate-y-1/2" style={{ left: left(HUB_X - 11), top: top(hubY(i, hubs.length)) }}>
                  <HubButton hub={item} on={hub?.name === item.name} onPick={() => setCampus(chosen?.name === item.name ? null : item.name)} />
                </li>
              ))}
            </ul>

            {card && stop && <div className="absolute z-10 w-[17rem]" style={cardPlace(stop.id)}>{card}</div>}
          </div>
          <p className="border-t border-white/8 px-5 py-3 text-[13.5px] text-zinc-400">Point at a stop for its morning times and seats. Click a campus to see them for that campus.</p>
        </div>

        {/* Phones and tablets: choose a campus, then swipe the corridors */}
        <div data-corridors className="mt-7 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <MapBadge compact />
            <label className="flex min-w-0 flex-1 items-center justify-end gap-2.5 text-[14.5px] text-zinc-300">
              <span className="shrink-0">Going to</span>
              <select value={campus ?? ''} onChange={(event) => setCampus(event.target.value || null)} className="min-h-11 min-w-0 flex-1 rounded-xl sm:max-w-[15rem] border border-white/14 bg-[#121821] px-3 text-[16px] text-white">
                <option value="">Any campus</option>
                {hubs.map((item) => <option key={item.name} value={item.name}>{item.label}</option>)}
              </select>
            </label>
          </div>
          <ul className="ee-no-bar -mx-5 mt-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto scroll-px-5 px-5 pb-1 sm:-mx-8 sm:scroll-px-8 sm:px-8">
            {CORRIDORS.filter((corridor) => corridor.stops.some(lit)).map((corridor, _, shown) => (
              <li key={corridor.id} className={`shrink-0 snap-start rounded-2xl border border-white/12 bg-[#0b1018] p-4 ${shown.length > 1 ? 'w-[84%] sm:w-[20rem]' : 'w-full'}`}>
                <p className="ee-mono text-[12.5px] uppercase leading-5 text-yellow-300">Corridor {corridor.id} · {corridor.title}</p>
                <ol className="relative mt-2">
                  <span aria-hidden="true" className="absolute bottom-7 left-[0.95rem] top-6 w-[3px] rounded-full bg-yellow-400 shadow-[0_0_10px_rgba(232,187,64,0.5)]" />
                  {corridor.stops.map((item) => (
                    <li key={item.id} className={lit(item) ? '' : 'opacity-50'}>
                      <button type="button" data-stop={item.id} aria-expanded={openId === item.id} onClick={() => setOpenId(openId === item.id ? null : item.id)} className="relative flex min-h-12 w-full items-center gap-3 text-left text-[16px] text-zinc-100">
                        <span aria-hidden="true" className="grid w-8 shrink-0 place-items-center">
                          <span className={`h-4 w-4 rounded-full border-[3px] border-[#e8bb40] bg-[#fbe29a] ${openId === item.id ? 'shadow-[0_0_0_3px_#0b1018,0_0_0_5px_#e8bb40]' : ''}`} />
                        </span>
                        <span className={openId === item.id ? 'font-semibold text-white' : ''}>{item.label}</span>
                        <Icon name={openId === item.id ? 'minus' : 'plus'} size={17} className="ml-auto shrink-0 text-yellow-300" />
                      </button>
                      {openId === item.id && <div className="relative pb-2 pl-11">{card}</div>}
                    </li>
                  ))}
                  <li className="relative mt-1 flex min-h-12 items-center gap-3 text-[14.5px] text-zinc-300">
                    <span aria-hidden="true" className="grid w-8 shrink-0 place-items-center"><span className="h-5 w-5 rounded-md bg-yellow-400" /></span>
                    <span>Srinagar Highway / GT Road <Icon name="arrow-right" size={14} className="mx-0.5 inline text-yellow-300" /> <span className="font-semibold text-white">{hub ? hub.label : 'your campus'}</span></span>
                  </li>
                </ol>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** Campuses spread evenly down the right side, level with the top and bottom corridors. */
function hubY(index: number, count: number) {
  if (count < 2) return TRUNK.y;
  return 110 + (index * 320) / (count - 1);
}

/** Beside the open stop: under the top line, above the other two, and always inside the drawing. */
function cardPlace(stopId: string): React.CSSProperties {
  const corridor = CORRIDORS.find((item) => item.stops.some((stop) => stop.id === stopId))!;
  const x = STOP_X[corridor.stops.findIndex((stop) => stop.id === stopId)];
  const y = LINE_Y[corridor.id];
  return {
    left: `clamp(0.75rem, calc(${left(x)} - 8.5rem), calc(100% - 17.75rem))`,
    ...(corridor.id === 'a' ? { top: `calc(${top(y)} + 3.2rem)` } : { bottom: `calc(${top(H - y)} + 1.5rem)` }),
  };
}

function MapBadge({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  return (
    <p className={`flex items-center gap-2.5 ${className}`}>
      <Emblem width={42} />
      <span className={`ee-mono items-center gap-2 whitespace-nowrap rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-[12px] uppercase tracking-[0.03em] text-emerald-200 ${compact ? 'hidden sm:inline-flex' : 'inline-flex'}`}>
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Corridor map
      </span>
    </p>
  );
}

function HubButton({ hub, on, onPick }: { hub: CampusHub; on: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className="group flex min-h-11 items-center gap-2.5 whitespace-nowrap text-left">
      <span aria-hidden="true" className={`h-[1.05rem] w-[1.05rem] shrink-0 rounded-full border-[3px] border-[#e8bb40] bg-[#fbe29a] transition group-hover:scale-125 ${on ? 'shadow-[0_0_16px_rgba(232,187,64,0.8)]' : ''}`} />
      <span className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[14px] font-semibold transition ${on ? 'border-yellow-400/60 bg-yellow-400/[0.14] text-white' : 'border-transparent text-zinc-200 group-hover:border-white/20'}`}>
        <Icon name="pin" size={16} className="shrink-0 text-yellow-400" /> {hub.label}{hub.area && <span className="font-normal text-zinc-400">{hub.area}</span>}
      </span>
    </button>
  );
}

/** "7:10 AM" that never splits over two lines. */
const clock = (time: string) => formatTime12(time).replace(' ', '\u00a0');

/** What we know about one stop, from the office's own lists, and the way to book it. */
function StopCard({ stop, answer, onCampus, onClose }: { stop: CorridorStop; answer: StopAnswer; onCampus: (name: string) => void; onClose: () => void }) {
  const to = answer.hub?.label ?? null;
  return (
    <div role="group" aria-label={stop.label} aria-live="polite" className="ee-enter rounded-xl border border-white/16 bg-[#121821] p-4 shadow-[0_22px_50px_rgba(0,0,0,0.6)]">
      <div className="flex items-start gap-2">
        <Icon name="pin" size={18} className="mt-0.5 shrink-0 text-yellow-400" />
        <p className="min-w-0 flex-1 text-[15px] font-semibold leading-5 text-white">{stop.label}{to && <span className="block text-[13px] font-normal text-zinc-400">to {to}</span>}</p>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-400 hover:text-white">
          <Icon name="close" size={16} />
        </button>
      </div>
      {answer.kind === 'covered' ? <Covered answer={answer} /> : (
        <>
          <p className="mt-2 text-[13.5px] leading-5 text-zinc-300">
            {answer.hub ? `This stop isn’t on our ${answer.hub.label} list yet.` : 'We haven’t set times for this stop yet.'} Ask us and we’ll tell you the nearest one.
          </p>
          {answer.other && (
            <button type="button" onClick={() => onCampus(answer.other!.name)} className="mt-2 min-h-9 text-left text-[13.5px] font-semibold text-yellow-200 underline-offset-4 hover:underline">
              We do go from here to {answer.other.label}
            </button>
          )}
          <a href={whatsappLink(`Hi Eagles Elite, do you pick up from ${stop.label}${to ? ` for ${to}` : ''}? What time?`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-whatsapp mt-3 min-h-11 w-full px-3 text-sm">
            <Icon name="whatsapp" size={17} /> Ask about this stop
          </a>
        </>
      )}
    </div>
  );
}

function Covered({ answer }: { answer: Extract<StopAnswer, { kind: 'covered' }> }) {
  const { route, place } = answer;
  const times = route.times?.pickup ?? [];
  const badge = seatBadge(route.seatsLeft);
  return (
    <>
      <p className="ee-mono mt-2.5 text-[12.5px] leading-5 text-zinc-300">
        {times.length ? <>Morning pickups: {times.slice(0, 3).map(clock).join(' · ')}{times.length > 3 && ` +${times.length - 3}`}</> : 'We’ll confirm your pickup time with you.'}
      </p>
      {badge && <p className={`mt-2 w-fit rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium ${badge.tone}`}>{badge.text}</p>}
      {route.seatsLeft === 0 ? (
        <a href={whatsappLink(`Hi Eagles Elite, the ${route.name} route shows as full. Please add me to the waitlist from ${place}.`)} target="_blank" rel="noopener noreferrer" className="ee-btn ee-btn-secondary mt-3 min-h-11 w-full px-3 text-sm">
          Join the waitlist
        </a>
      ) : (
        <Link prefetch={false} href="/auth/signup" onClick={() => savePickedRoute(route.id, false, place)} className="ee-btn ee-btn-primary mt-3 min-h-11 w-full px-3 text-sm">
          Select this stop <Icon name="arrow-right" size={16} />
        </Link>
      )}
    </>
  );
}
