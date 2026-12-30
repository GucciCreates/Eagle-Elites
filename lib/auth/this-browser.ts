import { useSyncExternalStore } from 'react';

/**
 * The small browsers inside Instagram, Facebook, TikTok and Snapchat. Google refuses to sign anyone in there
 * ("disallowed_useragent"), and our Instagram link opens in exactly that.
 */
export const insideAnotherApp = (agent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent) =>
  /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok|Snapchat/i.test(agent);

const never = () => () => {};
export const useInsideAnotherApp = () => useSyncExternalStore(never, () => insideAnotherApp(), () => false);

/** Opens this page in the phone's own browser. Only Android has a way to ask for that. */
export const openOutside = (address: URL, agent: string) =>
  /Android/i.test(agent) ? `intent://${address.host}${address.pathname}${address.search}#Intent;scheme=${address.protocol.slice(0, -1)};end` : null;

// How they logged in last time, so nobody makes a password for an account that uses Google.
const LAST = 'ee-last-login';
export type LoginWay = 'google' | 'email';
/** Private windows can refuse to keep anything. That is fine. */
const quietly = <T,>(work: () => T): T | null => { try { return work(); } catch { return null; } };
export const rememberLogin = (way: LoginWay) => void quietly(() => localStorage.setItem(LAST, way));
export const useLastLogin = () => useSyncExternalStore(never, () => quietly(() => localStorage.getItem(LAST)) as LoginWay | null, () => null);

// The email they typed, carried to the next page. Kept in this tab only, and never in the address, where it would end up in logs.
const TYPED = 'ee-typed-email';
const SENT = 'ee-email-sent-to';
export const carryEmail = (email: string) => void quietly(() => sessionStorage.setItem(TYPED, email));
export const carriedEmail = () => quietly(() => sessionStorage.getItem(TYPED)) ?? '';
/** Who the sign-up email went to, so "Check your email" is still there after a look in the inbox. */
export const keepSentTo = (email: string) => void quietly(() => (email ? sessionStorage.setItem(SENT, email) : sessionStorage.removeItem(SENT)));
export const sentToBefore = () => quietly(() => sessionStorage.getItem(SENT)) ?? '';
