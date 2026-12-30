'use client';

import { useState } from 'react';
import { areasOf, type StopLike } from '@/lib/sectors';

type Stop = StopLike & { id: string; name: string; subsector?: string | null; area?: string | null; route_position?: number | null };

/**
 * Picking a stop in steps: the area, its subsector, then the exact stop where
 * the subsector has more than one. Null when no stop has an area, so a
 * plain list of stops is enough.
 */
export function useStopChoice(stops: Stop[], value: string, onChange: (stopId: string) => void) {
  // What was picked on the way to a stop; a chosen stop says both itself.
  const [part, setPart] = useState({ area: '', subsector: '' });
  if (!stops.some((stop) => stop.home_route_id || stop.area)) return null;
  const areas = areasOf(stops);
  const saved = areas.flatMap((area) => area.subsectors.map((subsector) => ({ area, subsector }))).find(({ subsector }) => subsector.stops.some((stop) => stop.id === value));
  const area = saved?.area ?? areas.find((item) => item.name === part.area) ?? (areas.length === 1 ? areas[0] : null);
  const subsector = saved?.subsector ?? area?.subsectors.find((item) => item.name === part.subsector) ?? null;
  const pick = (areaName: string, subsectorName: string) => {
    const nextArea = areas.find((item) => item.name === areaName);
    const next = nextArea?.subsectors.find((item) => item.name === subsectorName) ?? (nextArea?.subsectors.length === 1 ? nextArea.subsectors[0] : null);
    setPart({ area: areaName, subsector: next?.name ?? '' });
    onChange(next?.stops.length === 1 ? next.stops[0].id : '');
  };
  return {
    areas,
    area: area?.name ?? '',
    subsectors: area?.subsectors ?? [],
    subsector: subsector?.name ?? '',
    /** Only where there is something left to choose. */
    stops: subsector && subsector.stops.length > 1 ? subsector.stops : [],
    pickArea: (name: string) => pick(name, ''),
    pickSubsector: (name: string) => pick(area?.name ?? '', name),
  };
}
