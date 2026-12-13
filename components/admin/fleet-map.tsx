'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/ui/icons';
import { AREAS, GRID, HILLS, LAKE, ROADS, MAX_ZOOM, MIN_ZOOM, clampView, fitView, labelCorner, panBy, placeLabels, projector, type Labelled, type MapView } from '@/lib/map/fleet-map';
import { CAMPUSES } from '@/lib/map/places';
import type { Point } from '@/lib/live-van';

export type MapVan = { key: string; number: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'muted'; point: Point; says: string };

const path = (points: { x: number; y: number }[], close = false) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}`;
/** Plex Mono at 11px is about this wide per letter. */
const tagWidth = (text: string) => Math.round(text.length * 6.8 + 14);

/**
 * Every van at its real position on our own sketch of the area. Drag to move,
 * the buttons zoom, and the last one brings every van back into view.
 */
export default function FleetMap({ vans, selected, onSelect }: { vans: MapVan[]; selected: string | null; onSelect: (key: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 720, height: 380 });
  /** Null = follow the vans. */
  const [view, setView] = useState<MapView | null>(null);
  const drag = useRef<{ x: number; y: number; from: MapView; moved: boolean } | null>(null);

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
  const fitted = useMemo(() => fitView([...vans.map((van) => van.point), ...CAMPUSES], width, height), [height, vans, width]);
  const picked = vans.find((van) => van.key === selected) ?? null;
  const shown = view ?? (picked ? clampView({ centre: picked.point, zoom: Math.max(fitted.zoom, 4) }) : fitted);
  const project = projector(shown, width, height);
  const zoomBy = (factor: number) => setView(clampView({ centre: shown.centre, zoom: shown.zoom * factor }));

  const dots = [
    ...[...vans].sort((a, b) => Number(b.key === selected) - Number(a.key === selected)).map((van) => ({ kind: 'van' as const, key: van.key, text: van.number, van, ...project(van.point) })),
    ...CAMPUSES.map((campus) => ({ kind: 'campus' as const, key: campus.key, text: campus.label, van: null, ...project(campus) })),
  ].filter((dot) => dot.x > -20 && dot.y > -20 && dot.x < width + 20 && dot.y < height + 20);
  const labels: Labelled[] = dots.map((dot) => ({ key: dot.key, x: dot.x, y: dot.y, width: tagWidth(dot.text), height: dot.kind === 'van' ? 20 : 15 }));
  const vanKeys = new Set(vans.map((van) => van.key));
  const spots = placeLabels(labels, width, height, (key) => vanKeys.has(key));

  return (
    <div className="ee-fleet-map relative h-full min-h-72 w-full overflow-hidden">
      <div
        ref={box}
        className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing"
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, from: shown, moved: false };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (!start.moved && Math.hypot(dx, dy) < 5) return;
          if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
          start.moved = true;
          setView(panBy(start.from, dx, dy, width, height));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={vans.length ? `Map: ${vans.map((van) => `${van.number}, ${van.says}`).join('; ')}` : 'Map of the campuses. No van is on the road.'} className="block select-none">
          <path d={path(HILLS.map(project), true)} className="fm-hills" />
          <path d={path(LAKE.map(project), true)} className="fm-lake" />
          {GRID.map((line, index) => (
            <path key={index} d={path(line.map(project))} className="fm-grid" />
          ))}
          {ROADS.map((road) => (
            <path key={road.name} d={path(road.points.map(project))} className={road.main ? 'fm-road-main' : 'fm-road'} />
          ))}
          {ROADS.map((road) => {
            if (!road.label) return null;
            // Along the road's longest stretch, so the name has room.
            const points = road.points.map(project);
            let best = 0;
            let length = 0;
            for (let i = 1; i < points.length; i += 1) {
              const span = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
              if (span > length) [best, length] = [i, span];
            }
            if (length < 70) return null;
            const [a, b] = [points[best - 1], points[best]];
            let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            if (angle > 90) angle -= 180;
            if (angle < -90) angle += 180;
            return (
              <text key={road.name} transform={`translate(${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2).toFixed(1)}) rotate(${angle.toFixed(1)})`} dy={-6} textAnchor="middle" className="fm-road-name">
                {road.label}
              </text>
            );
          })}
          {AREAS.filter((area) => area.big || shown.zoom >= 1.6).map((area) => {
            const at = project(area);
            return (
              <text key={area.name} x={at.x} y={at.y} textAnchor="middle" className={area.big ? 'fm-city' : 'fm-area'}>
                {area.name}
              </text>
            );
          })}
          {dots
            .filter((dot) => dot.kind === 'campus')
            .map((dot) => {
              const spot = spots.get(dot.key);
              const item = labels.find((label) => label.key === dot.key)!;
              const corner = spot && labelCorner(item, spot);
              return (
                <g key={dot.key}>
                  <circle cx={dot.x} cy={dot.y} r={4.5} className="fm-campus" />
                  {corner && (
                    <text x={corner.x + item.width / 2} y={corner.y + 11} textAnchor="middle" className="fm-campus-name">
                      {dot.text}
                    </text>
                  )}
                </g>
              );
            })}
          {[...dots].reverse().map((dot) => {
            if (!dot.van) return null;
            const item = labels.find((label) => label.key === dot.key)!;
            const corner = labelCorner(item, spots.get(dot.key) ?? 'below');
            const on = dot.key === selected;
            return (
              <g key={dot.key} data-tone={dot.van.tone} data-on={on || undefined} className="fm-van" onClick={() => !drag.current?.moved && onSelect(on ? null : dot.key)}>
                <circle cx={dot.x} cy={dot.y} r={14} className="fm-glow" />
                <circle cx={dot.x} cy={dot.y} r={dot.van.tone === 'bad' || on ? 6.5 : 5} className="fm-dot" />
                <rect x={corner.x} y={corner.y} width={item.width} height={item.height} rx={5} className="fm-tag" />
                <text x={corner.x + item.width / 2} y={corner.y + 14} textAnchor="middle" className="fm-tag-text">
                  {dot.text}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="absolute bottom-3 right-3 grid overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900">
        {(
          [
            { label: 'Zoom in', icon: 'plus', run: () => zoomBy(1.6), off: shown.zoom >= MAX_ZOOM },
            { label: 'Zoom out', icon: 'minus', run: () => zoomBy(1 / 1.6), off: shown.zoom <= MIN_ZOOM },
            {
              label: 'Show every van',
              icon: 'expand',
              run: () => {
                setView(null);
                onSelect(null);
              },
              off: false,
            },
          ] as const
        ).map((button) => (
          <button key={button.label} type="button" aria-label={button.label} title={button.label} disabled={button.off} onClick={button.run} className="grid h-9 w-9 place-items-center border-b border-zinc-700 text-zinc-300 last:border-0 hover:bg-white/[0.06] disabled:opacity-40">
            <Icon name={button.icon} size={16} />
          </button>
        ))}
      </div>
    </div>
  );
}
