'use client';

import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import type { VanLive } from '@/components/student/use-van-live';
import { distanceKm, etaMinutes, freshness, leaveAdvice, osmEmbed, osmLink, roadDistanceText, type LeaveAdvice } from '@/lib/live-van';
import type { Campus } from '@/lib/map/places';
import { PROBLEM_LABELS, type TripLeg } from '@/lib/ops/trip-messages';
import { projectTrail } from '@/lib/student/trail-map';
import { STAGE_TEXT, type Countdown, type LiveTrip } from '@/lib/student/trip-live';

const STEPS: Record<TripLeg, string[]> = {
  morning: ['Left', 'On the way', 'Near', 'Picked up'],
  evening: ['Campus', 'On the way', '', 'Home'],
};

const WALK_KEY = 'ee:walk-minutes';
const readWalk = () => {
  try {
    const saved = localStorage.getItem(WALK_KEY);
    const value = Number(saved);
    return saved !== null && Number.isInteger(value) && value >= 0 && value <= 30 ? value : 5;
  } catch {
    return 5;
  }
};

type PillTone = 'good' | 'gold' | 'bad' | 'muted';
const PILL: Record<PillTone, string> = {
  good: 'border-emerald-400/60 bg-emerald-400/[0.14] text-[var(--st-good)] shadow-[0_0_18px_rgba(74,222,128,0.18)]',
  gold: 'border-yellow-300/50 bg-[var(--st-gold-soft)] text-[var(--st-gold-text)]',
  bad: 'border-red-300/50 bg-[var(--st-bad-soft)] text-[var(--st-bad-text)]',
  muted: 'border-[var(--st-line-strong)] bg-white/[0.04] text-zinc-300',
};

/**
 * Home's first card: where today's van is. With the driver sharing, a map of
 * the van, its trail and the rider's stop; otherwise how far the trip has
 * got. One card for the live status, the map and when to leave.
 */
export default function LiveRouteCard({
  live,
  van,
  vehicle,
  stopName,
  campus,
  atStop,
  countdown,
}: {
  live: LiveTrip | null;
  van: VanLive | null;
  vehicle: string | null;
  stopName: string | null;
  campus: Campus | null;
  /** The driver tapped "I'm here" at this rider's stop. */
  atStop: boolean;
  countdown: Countdown | null;
}) {
  const leg = live?.leg ?? 'morning';
  const stage = live?.stage ?? 'waiting';
  const moving = stage === 'left' || stage === 'near';
  const point = moving ? (van?.point ?? null) : null;
  const stop = van?.stop ?? null;
  // Distance and "leave now" only make sense before the morning pickup.
  const km = point && stop && leg === 'morning' && !atStop ? distanceKm(point, stop) : null;
  const eta = km !== null ? etaMinutes(km, van?.van?.speed_kmh) : null;
  const fresh = point && van?.van ? freshness(van.van.updated_at, van.now) : null;

  const stageText = live?.text ?? STAGE_TEXT[leg][stage];
  const pill: { tone: PillTone; text: string; pulse: boolean } = live?.problem
    ? { tone: 'bad', text: `Delay: ${PROBLEM_LABELS[live.problem].toLowerCase()}`, pulse: true }
    : atStop
      ? { tone: 'gold', text: 'At your stop', pulse: true }
      : fresh?.stale
        ? { tone: 'muted', text: `Last seen ${fresh.label}`, pulse: false }
        : eta !== null && km !== null
          ? { tone: 'good', text: `LIVE · ${eta} min away (${roadDistanceText(km)})`, pulse: true }
          : moving
            ? { tone: 'good', text: `LIVE · ${stageText}`, pulse: true }
            : stage === 'waiting'
              ? { tone: 'muted', text: stageText, pulse: false }
              : { tone: 'good', text: stageText, pulse: false };

  return (
    <section aria-labelledby="van-title" className="st-card st-rise overflow-hidden">
      <h2 id="van-title" className="sr-only">Where’s my van</h2>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--st-line)] px-4 py-3.5">
        <p role="status" className={`inline-flex min-h-7 items-center gap-2 rounded-full border px-2.5 text-[13px] font-semibold ${PILL[pill.tone]}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current ${pill.pulse ? 'st-live' : ''}`} />
          {pill.text}
        </p>
        <p className="text-[13.5px] font-semibold text-zinc-100">
          {leg === 'morning' ? 'Morning' : 'Return'}
          <span className="hidden min-[440px]:inline"> route</span>
          {vehicle && <span className="ee-mono"> · {vehicle}</span>}
        </p>
      </div>

      {point && van ? (
        <RouteMap van={van} vehicle={vehicle} stopName={stopName} campus={campus} eta={eta} km={km} atStop={atStop} freshLabel={fresh ? (fresh.stale ? `last seen ${fresh.label}` : `updated ${fresh.label}`) : null} morning={leg === 'morning'} />
      ) : (
        <div className="px-4 pb-4 pt-6">
          <Track progress={live?.progress ?? 4} moving={moving} leg={leg} />
          {countdown ? (
            <p aria-live="polite" className={`mt-4 flex items-center gap-2 text-[15px] font-semibold ${countdown.tone === 'bad' ? 'text-[var(--st-bad-text)]' : countdown.tone === 'gold' ? 'text-[var(--st-gold-text)]' : 'text-zinc-200'}`}>
              <Icon name="clock" size={16} className={countdown.urgent ? 'st-live' : 'text-[var(--st-muted)]'} />
              {countdown.text}
            </p>
          ) : (
            moving && <p className="mt-4 text-sm text-[var(--st-muted)]">The driver isn’t sharing the van’s position right now.</p>
          )}
        </div>
      )}
    </section>
  );
}

/** How far the trip has got, when there's no position to put on a map. */
function Track({ progress, moving, leg }: { progress: number; moving: boolean; leg: TripLeg }) {
  return (
    <div aria-hidden="true">
      <div className="relative h-1.5 rounded-full bg-white/[0.08]">
        <div className="st-fill absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-yellow-300/50 to-[var(--st-gold)]" style={{ width: `${progress}%` }} />
        <span
          className={`st-van absolute top-1/2 grid h-8 w-8 place-items-center rounded-full bg-[var(--st-gold)] text-[#06080c] shadow-[0_0_0_6px_rgba(232,187,64,0.18)] ${moving ? 'st-van-bob' : ''}`}
          style={{ left: `${Math.min(Math.max(progress, 5), 95)}%`, transform: 'translate(-50%, -50%)' }}
        >
          <Icon name="van" size={17} />
        </span>
      </div>
      <div className="mt-4 grid grid-cols-4 text-[11px] font-medium text-[var(--st-muted)]">
        {STEPS[leg].map((step, index) => (
          <span key={index} className={index === 0 ? 'text-left' : index === 3 ? 'text-right' : 'text-center'}>
            {step}
          </span>
        ))}
      </div>
    </div>
  );
}

const MAP_H = 212;

/** The map panel's real width, so labels stay crisp at any size. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(358);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => entry.contentRect.width > 0 && setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

function RouteMap({
  van,
  vehicle,
  stopName,
  campus,
  eta,
  km,
  atStop,
  freshLabel,
  morning,
}: {
  van: VanLive;
  vehicle: string | null;
  stopName: string | null;
  campus: Campus | null;
  eta: number | null;
  km: number | null;
  atStop: boolean;
  freshLabel: string | null;
  morning: boolean;
}) {
  const { ref, width } = useWidth();
  const [street, setStreet] = useState(false);
  const { walk, changeWalk, notify, askNotify, advice } = useLeaveAdvice(eta);
  if (!van.point) return null;

  return (
    <>
      <div ref={ref} className="relative overflow-hidden bg-[#141a23]" style={{ height: MAP_H }}>
        {street ? (
          <iframe title="Street map showing your van" src={osmEmbed(van.point, van.stop)} loading="lazy" className="block h-full w-full border-0 bg-[var(--st-raised)]" referrerPolicy="no-referrer" />
        ) : (
          <Sketch van={van} vehicle={vehicle} stopName={stopName} campus={campus} eta={eta} km={km} width={width} />
        )}
      </div>
      <div className="border-t border-[var(--st-line)] px-4 py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{stopName ? `Your stop: ${stopName}` : 'Your stop isn’t set'}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] text-[var(--st-muted)]">
              <Icon name="van" size={15} className="shrink-0" />
              <span className="truncate">
                {atStop ? 'The van is here' : eta !== null ? `About ${eta} min away` : morning && !van.stop ? 'Your stop isn’t on the map yet' : 'On the road'}
                {freshLabel ? ` · ${freshLabel}` : ''}
              </span>
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" aria-pressed={street} onClick={() => setStreet((value) => !value)} className="st-press min-h-11 rounded-xl border border-[var(--st-line-strong)] px-3 text-[13px] font-semibold">
              {street ? 'Route view' : 'Street map'}
            </button>
            {street && (
              <a href={osmLink(van.point)} target="_blank" rel="noopener noreferrer" aria-label="Open the street map in a new tab" className="st-press grid h-11 w-11 place-items-center rounded-xl border border-[var(--st-line-strong)]">
                <Icon name="arrow-up-right" size={17} />
              </a>
            )}
          </div>
        </div>
        {advice && (
          <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 border-t border-[var(--st-line)] pt-3 text-[13.5px] text-[var(--st-muted)]">
            <p role="status" className={`mr-auto flex items-center gap-2 font-semibold ${advice.tone === 'bad' ? 'text-[var(--st-bad-text)]' : advice.tone === 'gold' ? 'text-[var(--st-gold-text)]' : 'text-zinc-200'}`}>
              <Icon name={advice.alert ? 'flag' : 'clock'} size={16} className="shrink-0" />
              {advice.alert ? 'Leave now' : `Leave in ${Math.max(1, (eta ?? 0) - walk - 2)} min`}
            </p>
            <label className="flex items-center gap-2">
              Walk
              <select value={walk} onChange={(event) => changeWalk(Number(event.target.value))} aria-label="Minutes you walk to your stop" className="min-h-10 rounded-xl border border-[var(--st-line-strong)] bg-[var(--st-raised)] px-2 text-zinc-100">
                {[0, 2, 5, 8, 10, 15, 20].map((value) => (
                  <option key={value} value={value}>
                    {value} min
                  </option>
                ))}
              </select>
            </label>
            {!notify && (
              <button type="button" onClick={askNotify} aria-label="Alert me when to leave" title="Alert me when to leave" className="st-press grid h-10 w-10 place-items-center rounded-xl border border-yellow-300/40 text-[var(--st-gold-text)]">
                <Icon name="bell" size={17} />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/** When to set off, from the van's minutes away and the rider's own walk. Buzzes once at "leave now". */
function useLeaveAdvice(eta: number | null) {
  const [walk, setWalk] = useState(5);
  // True hides the button: already allowed, or this browser can't.
  const [notify, setNotify] = useState(true);
  const alerted = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWalk(readWalk());
      setNotify(typeof Notification === 'undefined' || Notification.permission === 'granted');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const advice: LeaveAdvice | null = eta !== null ? leaveAdvice(eta, walk) : null;

  useEffect(() => {
    if (!advice?.alert || alerted.current) return;
    alerted.current = true;
    try {
      navigator.vibrate?.([200, 100, 200]);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification('Leave now for your stop', { body: advice.text, tag: 'ee-leave-now' });
    } catch {
      /* not supported */
    }
  }, [advice]);

  return {
    advice,
    walk,
    changeWalk: (value: number) => {
      setWalk(value);
      try {
        localStorage.setItem(WALK_KEY, String(value));
      } catch {
        /* storage blocked */
      }
    },
    notify,
    askNotify: () => void Notification.requestPermission().then((answer) => setNotify(answer === 'granted')),
  };
}

const clampText = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * A sketch, not a street map: the van's trail since the page opened, where it
 * is now, the stop and the campus, to scale and north up, over a plain block
 * pattern. "Street map" shows the real streets.
 */
function Sketch({ van, vehicle, stopName, campus, eta, km, width }: { van: VanLive; vehicle: string | null; stopName: string | null; campus: Campus | null; eta: number | null; km: number | null; width: number }) {
  // The campus joins only when it's near enough not to shrink the van and stop to a dot.
  const anchor = van.stop ?? van.point;
  const showCampus = campus && anchor && distanceKm(anchor, campus) <= Math.max(4, (km ?? 2) * 2.5) ? campus : null;
  const drawn = projectTrail({ trail: van.trail, van: van.point, stop: van.stop, campus: showCampus, width, height: MAP_H, pad: 46 });
  if (!drawn?.van) return null;
  const { van: at, stop, campus: end } = drawn;
  const trail = [...drawn.trail, at].map((p) => `${p.x},${p.y}`).join(' ');
  const label = `Route sketch: ${eta !== null ? `the van is about ${eta} minutes from your stop` : 'where the van is now'}`;

  return (
    <svg viewBox={`0 0 ${width} ${MAP_H}`} width={width} height={MAP_H} role="img" aria-label={label} className="block">
      <defs>
        <pattern id="st-blocks" width="132" height="96" patternUnits="userSpaceOnUse" patternTransform="rotate(-31)">
          <rect width="132" height="96" fill="#2a323f" />
          <g fill="#19202b">
            <rect x="3" y="3" width="38" height="27" />
            <rect x="43" y="3" width="24" height="27" />
            <rect x="69" y="3" width="28" height="27" />
            <rect x="99" y="3" width="30" height="42" />
            <rect x="3" y="32" width="18" height="28" />
            <rect x="23" y="32" width="44" height="13" />
            <rect x="23" y="47" width="44" height="13" />
            <rect x="99" y="47" width="30" height="13" />
            <rect x="3" y="64" width="30" height="29" />
            <rect x="35" y="64" width="32" height="14" />
            <rect x="35" y="80" width="32" height="13" />
            <rect x="71" y="64" width="26" height="29" />
            <rect x="99" y="64" width="30" height="29" />
          </g>
          <rect x="69" y="32" width="28" height="28" fill="#17302b" />
        </pattern>
        <radialGradient id="st-map-shade" cx="50%" cy="45%" r="75%">
          <stop offset="0.4" stopColor="#141a23" stopOpacity="0" />
          <stop offset="1" stopColor="#0d1219" stopOpacity="0.85" />
        </radialGradient>
        <filter id="st-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
      </defs>
      <rect width={width} height={MAP_H} fill="url(#st-blocks)" />
      <rect width={width} height={MAP_H} fill="url(#st-map-shade)" />

      {stop && end && <line x1={stop.x} y1={stop.y} x2={end.x} y2={end.y} stroke="#e8bb40" strokeOpacity="0.45" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />}
      {stop && <line x1={at.x} y1={at.y} x2={stop.x} y2={stop.y} stroke="#e8bb40" strokeOpacity="0.75" strokeWidth="3" strokeDasharray="1 8" strokeLinecap="round" />}
      <polyline points={trail} fill="none" stroke="#e8bb40" strokeOpacity="0.5" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" filter="url(#st-glow)" />
      <polyline points={trail} fill="none" stroke="#e8bb40" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      {drawn.trail.slice(0, -1).map((p, index) => (
        <circle key={index} cx={p.x} cy={p.y} r="4" fill="#8a7030" stroke="#e8bb40" strokeWidth="2" />
      ))}

      {end && showCampus && (
        <g>
          <circle cx={end.x} cy={end.y} r="5.5" fill="#e8bb40" stroke="#fff" strokeWidth="2.5" />
          <MapLabel x={end.x} y={end.y} text={showCampus.label} width={width} above={end.y > MAP_H / 2 ? end.y > MAP_H - 44 : end.y > 40} />
        </g>
      )}
      {stop && (
        <g>
          <circle cx={stop.x} cy={stop.y} r="6.5" fill="#e8bb40" stroke="#fff" strokeWidth="2.5" />
          <MapLabel x={stop.x} y={stop.y} text={clampText(stopName?.split(',')[0] ?? 'Your stop', 22)} width={width} above={stop.y > MAP_H - 44} />
        </g>
      )}

      <circle cx={at.x} cy={at.y} r="24" fill="#e8bb40" fillOpacity="0.14" className="st-live" />
      <circle cx={at.x} cy={at.y} r="15" fill="#e8bb40" stroke="#06080c" strokeOpacity="0.5" />
      <g transform={`translate(${at.x - 9} ${at.y - 9}) scale(0.75)`} fill="none" stroke="#06080c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7a2 2 0 0 1 2-2h10l5 5v6a1 1 0 0 1-1 1H3V7Zm0 4h17M15 5v6M7 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
      </g>
      {vehicle && (
        <g>
          <rect x={Math.min(Math.max(at.x - 29, 4), width - 62)} y={at.y > 52 ? at.y - 46 : at.y + 22} width="58" height="22" rx="5" fill="#f1cf6c" />
          <text x={Math.min(Math.max(at.x, 33), width - 33)} y={at.y > 52 ? at.y - 30.5 : at.y + 37.5} textAnchor="middle" fill="#06080c" fontSize="12.5" fontWeight="700" fontFamily="var(--font-plex-mono), monospace">
            {clampText(vehicle, 8)}
          </text>
        </g>
      )}
    </svg>
  );
}

function MapLabel({ x, y, text, width, above }: { x: number; y: number; text: string; width: number; above: boolean }) {
  const w = text.length * 6.6 + 18;
  const cx = Math.min(Math.max(x, w / 2 + 4), width - w / 2 - 4);
  const top = above ? y - 35 : y + 12;
  return (
    <g>
      <rect x={cx - w / 2} y={top} width={w} height="23" rx="5" fill="#1a212c" fillOpacity="0.94" stroke="#3a4456" />
      <text x={cx} y={top + 15.5} textAnchor="middle" fill="#e6eaf0" fontSize="12" fontWeight="600">
        {text}
      </text>
    </g>
  );
}
