import { Preferences } from '@capacitor/preferences';
import type { SavedRides } from '@/lib/student/saved-rides';

// In place of lib/student/saved-rides.ts. Change the name when SavedRides changes shape: an update must not read the old one.
const key = 'rides-2';
const MAPS = ['week', 'days', 'holidays', 'moved', 'vans', 'plans'] as const;

export async function readRides(): Promise<SavedRides | null> {
  const [{ value }, { keys }] = await Promise.all([Preferences.get({ key }), Preferences.keys()]);
  // Only for someone who is logged in.
  if (!value || !keys.some((name) => name.endsWith('-auth-token'))) return null;
  const { data, ...rest } = JSON.parse(value);
  return { ...rest, data: { ...data, ...Object.fromEntries(MAPS.map((name) => [name, new Map(data[name])])) } };
}

export function keepRides({ data, ...rest }: SavedRides) {
  return Preferences.set({ key, value: JSON.stringify({ ...rest, data: { ...data, ...Object.fromEntries(MAPS.map((name) => [name, [...(data[name] ?? [])]])) } }) });
}

export const forgetRides = () => Preferences.remove({ key });
