import type { TripLeg } from '@/lib/ops/trip-messages';
import { samePlace, type Run, type RunStop } from './plan';

/**
 * What the office edits: campuses and stops by name. Each campus has its own
 * row for a stop, so one line here can be two rows in the database.
 */

export type Point = { id: string; name: string; route_id: string | null; active?: boolean };
export type Campus = { id: string; name: string };
export type DraftStop = { name: string; time: string };
export type DraftCampus = { id: string; name: string; time: string };
export type RunDraft = { id: string | null; name: string; leg: TripLeg; weekdays: number[] | null; active: boolean; stops: DraftStop[]; campuses: DraftCampus[] };

export function draftOf(run: Run): RunDraft {
  const stops: DraftStop[] = [];
  for (const stop of run.stops) {
    if (stop.kind === 'stop' && !stops.some((item) => samePlace(item.name, stop.name))) stops.push({ name: stop.name, time: stop.time ?? '' });
  }
  return {
    id: run.id,
    name: run.name,
    leg: run.leg,
    weekdays: run.weekdays,
    active: run.active,
    stops,
    campuses: run.stops.flatMap((stop) => (stop.kind === 'campus' ? [{ id: stop.placeId, name: stop.name, time: stop.time ?? '' }] : [])),
  };
}

/** "Morning 3": the first number not used yet. */
export function newName(leg: TripLeg, runs: Pick<Run, 'name' | 'leg'>[]) {
  const word = leg === 'morning' ? 'Morning' : 'Return';
  for (let number = 1; ; number += 1) if (!runs.some((run) => samePlace(run.name, `${word} ${number}`))) return `${word} ${number}`;
}

/** A copy to change the times of. The way home calls at the stops in reverse. */
export function copyDraft(draft: RunDraft, leg: TripLeg, runs: Pick<Run, 'name' | 'leg'>[]): RunDraft {
  const turned = leg !== draft.leg;
  return {
    ...draft,
    id: null,
    name: newName(leg, runs),
    leg,
    stops: turned ? [...draft.stops].reverse().map((stop) => ({ name: stop.name, time: '' })) : draft.stops.map((stop) => ({ ...stop })),
    campuses: draft.campuses.map((campus) => ({ ...campus, time: turned ? '' : campus.time })),
  };
}

const pad = (value: number) => String(value).padStart(2, '0');

/** The first time, then one every `gap` minutes down the list. */
export function spaceOut<T extends { time: string }>(list: T[], gap: number): T[] {
  const first = list[0]?.time;
  if (!first) return list;
  const start = Number(first.slice(0, 2)) * 60 + Number(first.slice(3, 5));
  return list.map((item, index) => {
    const at = Math.min(start + index * gap, 23 * 60 + 59);
    return { ...item, time: `${pad(Math.floor(at / 60))}:${pad(at % 60)}` };
  });
}

/** Campuses that don't have one of these stops on their own list yet. Saving adds it for them. */
export function missingPoints(draft: RunDraft, points: Point[]): { name: string; route_id: string }[] {
  return draft.stops.flatMap((stop) =>
    draft.campuses.filter((campus) => !points.some((point) => point.route_id === campus.id && samePlace(point.name, stop.name))).map((campus) => ({ name: stop.name.trim(), route_id: campus.id })),
  );
}

/** Places in driving order, ready for the database: gates first on the way home. */
export function placesOf(draft: RunDraft, points: Point[]): { kind: RunStop['kind']; place: string; time: string | null }[] {
  const stops = draft.stops.flatMap((stop) =>
    draft.campuses.flatMap((campus) => {
      const point = points.find((item) => item.route_id === campus.id && samePlace(item.name, stop.name));
      return point ? [{ kind: 'stop' as const, place: point.id, time: stop.time || null }] : [];
    }),
  );
  const campuses = draft.campuses.map((campus) => ({ kind: 'campus' as const, place: campus.id, time: campus.time || null }));
  return draft.leg === 'morning' ? [...stops, ...campuses] : [...campuses, ...stops];
}

/** The draft as a run, to check it with the same rules as a saved one. */
export function asRun(draft: RunDraft): Pick<Run, 'leg' | 'stops'> {
  const stops = draft.stops.map((stop, index) => ({ kind: 'stop' as const, placeId: stop.name, name: stop.name, position: index, time: stop.time || null }));
  const campuses = draft.campuses.map((campus, index) => ({ kind: 'campus' as const, placeId: campus.id, name: campus.name, position: index, time: campus.time || null }));
  return { leg: draft.leg, stops: [...stops, ...campuses] };
}
