import { Preferences } from '@capacitor/preferences';
import type { SupabaseClient } from '@supabase/supabase-js';
import { forgetRides } from './saved-rides';

// The website keeps the login in cookies. The app keeps it in the phone's own storage,
// which the phone doesn't clear when it runs low on space.
export const auth = {
  flowType: 'pkce',
  detectSessionInUrl: false,
  storage: {
    getItem: async (key: string) => (await Preferences.get({ key })).value,
    setItem: (key: string, value: string) => Preferences.set({ key, value }),
    removeItem: (key: string) => Preferences.remove({ key }),
  },
} as const;

/** Logging out takes everything off the phone, with or without internet. */
export function onPhone<Client extends SupabaseClient>(supabase: Client) {
  const signOut = supabase.auth.signOut.bind(supabase.auth);
  supabase.auth.signOut = async (options) => {
    const result = navigator.onLine ? await signOut(options) : { error: null };
    await Preferences.clear();
    return result;
  };
  // The login can also end by itself, for example after a new password.
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') void forgetRides();
  });
  return supabase;
}
