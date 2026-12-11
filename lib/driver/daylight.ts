/**
 * Glove mode's automatic screen: bright between sunrise and sunset, dark
 * otherwise. Sun times use the NOAA approximation (good to a couple of
 * minutes), for Islamabad by default, in Pakistan time (UTC+5, no DST).
 */

export type ScreenMode = 'auto' | 'day' | 'night';

const ISLAMABAD = { lat: 33.69, lng: 73.06 };
const PKT_OFFSET_MIN = 5 * 60;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Sunrise and sunset in minutes after midnight, Pakistan time. */
export function sunTimes(date: Date, place = ISLAMABAD) {
  const local = new Date(date.getTime() + PKT_OFFSET_MIN * 60_000);
  const start = Date.UTC(local.getUTCFullYear(), 0, 1);
  const day = Math.floor((Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - start) / 86_400_000) + 1;
  const g = ((2 * Math.PI) / 365) * (day - 1);
  const eqTime =
    229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const lat = rad(place.lat);
  const cosHa = Math.cos(rad(90.833)) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
  const ha = (Math.acos(Math.max(-1, Math.min(1, cosHa))) * 180) / Math.PI;
  const sunrise = 720 - 4 * (place.lng + ha) - eqTime + PKT_OFFSET_MIN;
  const sunset = 720 - 4 * (place.lng - ha) - eqTime + PKT_OFFSET_MIN;
  return { sunrise: Math.round(sunrise), sunset: Math.round(sunset) };
}

/** Minutes after midnight, Pakistan time. */
function pakistanClock(date: Date) {
  const local = new Date(date.getTime() + PKT_OFFSET_MIN * 60_000);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}

/** Whether the bright screen should be on. */
export function brightScreen(mode: ScreenMode, date = new Date()) {
  if (mode !== 'auto') return mode === 'day';
  const { sunrise, sunset } = sunTimes(date);
  const now = pakistanClock(date);
  return now >= sunrise && now < sunset;
}

/** Saved choice; the old on/off flag ('1') meant always bright. */
export function readScreenMode(saved: string | null): ScreenMode {
  if (saved === 'day' || saved === '1') return 'day';
  if (saved === 'night') return 'night';
  return 'auto';
}

export const NEXT_MODE: Record<ScreenMode, ScreenMode> = { auto: 'day', day: 'night', night: 'auto' };

export const MODE_LABEL: Record<ScreenMode, string> = {
  auto: 'Screen: automatic, bright in daylight. Tap for always bright.',
  day: 'Screen: always bright. Tap for always dark.',
  night: 'Screen: always dark. Tap for automatic.',
};

/** A short buzz on a tap, where the phone supports it. */
export function buzz(pattern: number | number[] = 35) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}
