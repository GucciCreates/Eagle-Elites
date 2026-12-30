/** Stops the office hid are no longer offered for new picks (Setup › Stops). */
export const shownStop = (stop: { active?: boolean | null }) => stop.active !== false;

/** The part of a home area a stop is in. A stop without one is its own subsector. */
export const subsectorOf = (stop: { name: string; subsector?: string | null }) => stop.subsector?.trim() || stop.name.trim();

/** "Gadwal, Main bazaar", or just "Gadwal" where the stop is the whole subsector. */
export function stopLabel(stop: { name: string; subsector?: string | null }): string {
  const subsector = subsectorOf(stop);
  return subsector.toLowerCase() === stop.name.trim().toLowerCase() ? stop.name.trim() : `${subsector}, ${stop.name.trim()}`;
}
