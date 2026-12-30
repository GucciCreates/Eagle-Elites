import type { JoinProfile } from '@/components/onboarding/photos-step';
import type { Now, RideData } from '@/lib/rides';
import type { HomeStop } from '@/lib/student/use-rides';

/** The last rides a student saw, for when there is no signal. */
export type SavedRides = { at: Now; student: JoinProfile; home: HomeStop | null; data: RideData };

// The website keeps nothing: the computer may be shared. The phone app does (mobile/src/saved-rides.ts).
export const readRides = async (): Promise<SavedRides | null> => null;
export const keepRides: (rides: SavedRides) => Promise<void> = async () => {};
