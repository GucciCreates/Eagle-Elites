/** Stops the office hid are no longer offered for new picks (Setup › Stops). */
export const shownStop = (stop: { active?: boolean | null }) => stop.active !== false;
