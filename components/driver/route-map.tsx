'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { halfHeight } from '@/components/driver/bottom-sheet';
import { paddedTime } from '@/lib/dashboard/student';
import { campusList, currentStep, headcount, mapsHref, ridersAt, stopProgress, stopShort, type Place, type Shift } from '@/lib/driver/trip-flow';
import type { Point } from '@/lib/live-van';
import { fitInside, nameSpot, placeSpot, routeSpots, SECTORS } from '@/lib/map/driver-route';
import { AREAS, GRID, HILLS, LAKE, ROADS, KX, baseScale, labelCorner, placeLabels, projector, type Labelled, type MapView, type XY } from '@/lib/map/fleet-map';
import { metroPath } from '@/lib/map/metro-path';
import { campusLabel } from '@/lib/public/coverage';

const line = (points: XY[], close = false) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
const TOP = 78;

type Look = 'done' | 'skip' | 'next' | 'active' | 'campus';

/** How a place looks on the route: behind the van, driven past, or still ahead. */
function lookOf(shift: Shift, place: Place, active: string | null): Look {
  if (place.kind === 'campus') return 'campus';
  if (headcount(shift, place) === 0) return 'skip';
  if (place.key === active) return 'active';
  return shift.finishedAt || (shift.leg === 'morning' && !ridersAt(shift, place).some((rider) => rider.status === 'booked')) ? 'done' : 'next';
}

/**
 * The shift's route on our own drawing of the city: no map service, so it
 * costs nothing and works without signal. Drag to move, pinch to zoom.
 */
export default function RouteMap({ shift, chosen, van: phone, noted, covered, onLocate }: { shift: Shift | null; chosen: string | null; /** This phone's position, if it is known. */ van: Point | null; /** A note sits under the top buttons. */ noted: boolean; /** The sheet is open to the top: no room for the buttons. */ covered: boolean; onLocate: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 390, height: 760 });
  /** Null = follow the shift. */
  const [view, setView] = useState<MapView | null>(null);
  const fingers = useRef(new Map<number, XY>());
  const start = useRef<{ view: MapView; at: XY; spread: number } | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const floor = halfHeight(height);
  const top = TOP + (noted ? 84 : 26);
  const step = shift ? currentStep(shift, chosen) : null;
  const here = step && 'place' in step ? step.place : null;
  const spots = useMemo(() => (shift ? routeSpots(shift) : []), [shift]);
  // A phone far outside the area would shrink the whole route to a dot.
  const van = phone && phone.lat > 33.3 && phone.lat < 34.1 && phone.lng > 72.4 && phone.lng < 73.5 ? phone : null;
  const fitted = useMemo(
    () => fitInside([...spots.map((spot) => spot.point), ...(van ? [van] : [])], width, height, { top, right: 78, bottom: floor + 46, left: 48 }),
    [floor, height, spots, top, van, width],
  );
  const shown = view ?? fitted;
  const project = projector(shown, width, height);
  const px = (baseScale(width, height) * shown.zoom * KX) / 100; // about how wide 0.01° is
  const onScreen = (p: XY, room = 40) => p.x > -room && p.x < width + room && p.y > -room && p.y < height + room;

  /* ---------- the city ---------- */

  const closeUp = px > 0.28;
  const sectors = useMemo(() => {
    if (!closeUp) return { streets: '', greens: '' };
    const place = projector(shown, width, height);
    const seen = SECTORS.filter((item) => {
      const p = place(item.middle);
      const room = px * 260;
      return p.x > -room && p.x < width + room && p.y > -room && p.y < height + room;
    });
    return { streets: seen.flatMap((item) => item.streets.map((points) => line(points.map(place)))).join(''), greens: seen.map((item) => line(item.green.map(place), true)).join('') };
  }, [closeUp, height, px, shown, width]);

  /* ---------- the route ---------- */

  const at = spots.map((spot) => ({ ...spot, ...project(spot.point), look: shift ? lookOf(shift, spot.place, here?.key ?? null) : ('next' as Look) }));
  const corner = Math.min(22, Math.max(6, px * 24));
  const trail = (points: XY[]) => (points.length > 1 ? metroPath(points.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]), corner) : '');
  const reached = here ? at.findIndex((spot) => spot.place.key === here.key) : -1;
  const ahead = trail(reached > 0 ? at.slice(reached) : at);
  const behind = reached > 0 ? trail(at.slice(0, reached + 1)) : '';
  const badge = van ? project(van) : here && !shift?.finishedAt ? (at[reached] ?? null) : null;
  const number = shift?.coasterNumber ?? 'Van';

  const labels: Labelled[] = [
    ...(badge ? [{ key: 'van', x: badge.x, y: badge.y + 12, width: number.length * 8 + 18, height: 22 }] : []),
    ...at
      // The van sitting on a stop covers its label; the sheet names it anyway.
      .filter((spot) => !badge || Math.hypot(spot.x - badge.x, spot.y - badge.y) > 30)
      .map((spot) => ({ key: spot.place.key, x: spot.x, y: spot.y + (spot.place.kind === 'campus' ? 2 : 6), width: textOf(spot.place, spot.look).length * 7 + 14, height: 21 })),
  ];
  const corners = placeLabels(labels, width, height - floor, (key) => key === 'van' || at.some((spot) => spot.place.key === key && (spot.look === 'campus' || spot.look === 'next')));
  const busy = (p: XY) => [...at, ...(badge ? [badge] : [])].some((spot) => Math.hypot(spot.x - p.x, spot.y - p.y) < 40);

  /* ---------- fingers ---------- */

  const hold = () => {
    const points = [...fingers.current.values()];
    if (!points.length) {
      start.current = null;
      return;
    }
    const [a, b] = points;
    start.current = { view: shown, at: b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a, spread: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 };
  };
  const move = (event: React.PointerEvent) => {
    if (!fingers.current.has(event.pointerId) || !start.current) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...fingers.current.values()];
    const now = b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : a;
    const from = start.current;
    const [dx, dy] = [now.x - from.at.x, now.y - from.at.y];
    if (!b && view === null && Math.hypot(dx, dy) < 6) return;
    const zoom = Math.min(22, Math.max(0.6, from.view.zoom * (b && from.spread ? Math.hypot(a.x - b.x, a.y - b.y) / from.spread : 1)));
    // The point that was under the fingers stays under them.
    const old = baseScale(width, height) * from.view.zoom;
    const next = baseScale(width, height) * zoom;
    const lat = from.view.centre.lat - (from.at.y - height / 2) / old;
    const lng = from.view.centre.lng + (from.at.x - width / 2) / (KX * old);
    setView({ zoom, centre: { lat: lat + (now.y - height / 2) / next, lng: lng - (now.x - width / 2) / (KX * next) } });
  };

  const recenter = () => {
    onLocate();
    // First back to the whole route; from there, close to the van.
    const close = fitInside([van ?? (here && placeSpot(here)) ?? fitted.centre], width, height, { top: TOP, right: 40, bottom: floor, left: 40 }, 9);
    setView(view || !(van ?? here) ? null : close);
  };

  const target = here ?? (shift ? campusList(shift)[0] : null) ?? null;
  const says = shift
    ? at.map((spot) => `${spot.place.kind === 'campus' ? campusLabel(spot.place.name) : stopShort(spot.place.name)}${{ done: ', done', skip: ', skipped today', active: ', the van is here now', next: '', campus: '' }[spot.look]}`).join('; ')
    : '';

  return (
    <div className="d-map absolute inset-0 overflow-hidden">
      <div
        ref={box}
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          hold();
        }}
        onPointerMove={move}
        onPointerUp={(event) => {
          fingers.current.delete(event.pointerId);
          hold();
        }}
        onPointerCancel={(event) => {
          fingers.current.delete(event.pointerId);
          hold();
        }}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={says ? `Route map: ${says}` : 'Map of Islamabad and Rawalpindi'} className="block select-none">
          <path d={line(HILLS.map(project), true)} className="dm-green" />
          <path d={line(LAKE.map(project), true)} className="dm-lake" />
          {sectors.greens && <path d={sectors.greens} className="dm-green" />}
          {sectors.streets && <path d={sectors.streets} className="dm-street" />}
          <path d={GRID.map((points) => line(points.map(project))).join('')} className="dm-grid" />
          {[false, true].map((main) => {
            const d = ROADS.filter((road) => road.main === main).map((road) => line(road.points.map(project))).join('');
            return (
              <g key={String(main)} data-main={main || undefined} className="dm-road">
                <path d={d} className="dm-road-edge" />
                <path d={d} className="dm-road-fill" />
              </g>
            );
          })}
          {closeUp
            ? SECTORS.map((item) => {
                const p = project(item.middle);
                return onScreen(p) && !busy(p) ? (
                  <text key={item.name} x={p.x} y={p.y + 4} textAnchor="middle" className="dm-sector">
                    {item.name}
                  </text>
                ) : null;
              })
            : AREAS.filter((area) => area.big).map((area) => {
                const p = project(area);
                return (
                  <text key={area.name} x={p.x} y={p.y} textAnchor="middle" className="dm-sector">
                    {area.name}
                  </text>
                );
              })}
          {ROADS.map((road) => {
            const spot = road.label ? nameSpot(road.points.map(project), width, TOP, height - floor) : null;
            return spot && spot.length > 120 && !busy(spot) ? (
              <text key={road.name} transform={`translate(${spot.x.toFixed(1)} ${spot.y.toFixed(1)}) rotate(${spot.angle.toFixed(1)})`} dy={-8} textAnchor="middle" className="dm-road-name">
                {road.label}
              </text>
            ) : null;
          })}

          {behind && <path d={behind} className="dm-behind" />}
          {ahead && (
            <>
              <path d={ahead} className="dm-route-glow" />
              <path d={ahead} className="dm-route-edge" />
              <path d={ahead} className="dm-route" />
            </>
          )}

          {at.map((spot) => {
            const spotLabel = labels.find((label) => label.key === spot.place.key);
            const where = corners.get(spot.place.key);
            const tag = spotLabel && where && labelCorner(spotLabel, where);
            const text = textOf(spot.place, spot.look);
            return (
              <g key={spot.place.key} data-look={spot.look} className="dm-stop">
                {spot.look === 'campus' ? (
                  <>
                    <circle cx={spot.x} cy={spot.y} r={6} className="dm-campus" />
                    <path transform={`translate(${spot.x - 7} ${spot.y - 25})`} d="M2 21V1.5h13.5l-3 4.6 3 4.6H4" className="dm-flag" />
                  </>
                ) : (
                  <>
                    {spot.look === 'active' && van && <circle cx={spot.x} cy={spot.y} r={13} className="dm-pulse" />}
                    <circle cx={spot.x} cy={spot.y} r={12.5} className="dm-node" />
                    {spot.look === 'done' ? (
                      <path d={`M${spot.x - 4.8} ${spot.y + 0.4}l3.3 3.3 6.3-6.6`} className="dm-check" />
                    ) : (
                      <text x={spot.x} y={spot.y + 4.6} textAnchor="middle" className="dm-number">
                        {shift ? stopProgress(shift, spot.place).index : ''}
                      </text>
                    )}
                  </>
                )}
                {tag && (
                  <>
                    <rect x={tag.x} y={tag.y} width={spotLabel.width} height={spotLabel.height} rx={6} className="dm-tag" />
                    <text x={tag.x + spotLabel.width / 2} y={tag.y + 15} textAnchor="middle" className="dm-tag-text">
                      {text}
                    </text>
                  </>
                )}
              </g>
            );
          })}

          {badge && (
            <g className="dm-van">
              <circle cx={badge.x} cy={badge.y} r={19} className="dm-pulse" />
              <circle cx={badge.x} cy={badge.y} r={19} className="dm-van-dot" />
              <g transform={`translate(${badge.x - 10.5} ${badge.y - 10.5}) scale(0.875)`} className="dm-van-icon">
                <path d="M6 4.5h12A1.5 1.5 0 0 1 19.5 6v11.5h-15V6A1.5 1.5 0 0 1 6 4.5Zm-1.5 7h15M7.5 17.5v2m9-2v2M8 14.6h.01m7.99 0h.01M10 4.5V7h4V4.5" />
              </g>
              {(() => {
                const item = labels[0];
                const tag = labelCorner(item, corners.get('van') ?? 'below');
                return (
                  <>
                    <rect x={tag.x} y={tag.y} width={item.width} height={item.height} rx={7} className="dm-tag" />
                    <text x={tag.x + item.width / 2} y={tag.y + 15.5} textAnchor="middle" className="dm-tag-text dm-tag-van">
                      {number}
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
      {!covered && (
        <div className="absolute right-4 z-10 grid gap-3" style={{ bottom: floor + 18 }}>
          {target && (
            <a href={mapsHref(target)} target="_blank" rel="noreferrer" aria-label={`Open ${target.name} in Google Maps${target.time ? `, ${paddedTime(target.time)}` : ''}`} className="d-glass d-press grid h-12 w-12 place-items-center rounded-full">
              <Icon name={'navigate' satisfies IconName} size={21} />
            </a>
          )}
          <button type="button" onClick={recenter} aria-label={view ? 'Show the whole route' : 'Show the van'} className="d-glass d-press grid h-12 w-12 place-items-center rounded-full">
            <Icon name="gps" size={22} />
          </button>
        </div>
      )}
    </div>
  );
}

/** "F-10 · Skip", "NUST H-12", "G-11". */
function textOf(place: Place, look: Look) {
  if (place.kind === 'campus') return campusLabel(place.name);
  const name = stopShort(place.name).replace(/\s+(markaz|chowk)$/i, '');
  return look === 'skip' ? `${name} · Skip` : name;
}
