// Stands in for next/navigation and next/link, so the website's own pages run inside the app.
import { Browser } from '@capacitor/browser';
import { useSyncExternalStore, type AnchorHTMLAttributes } from 'react';
import { flushSync } from 'react-dom';
import { inApp, LOGIN, NOT_A_STUDENT, WEBSITE } from './paths';

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** The page showing now. Only a different page fades: Rides and Fees are one, and move by themselves. */
let showing = window.location.pathname;
function turnPage() {
  const other = window.location.pathname !== showing;
  showing = window.location.pathname;
  const draw = () => {
    if (other) window.scrollTo({ top: 0, behavior: 'instant' });
    changed();
  };
  // Not under the opening screen: the phone would hold it still for the length of the fade.
  const still = !other || document.hidden || document.getElementById('opening') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || !document.startViewTransition) return draw();
  // Another page can come before this one has faded in. That is no fault.
  document.startViewTransition(() => flushSync(draw)).ready.catch(() => {});
}
window.addEventListener('popstate', turnPage);

function open(href: string, how: 'pushState' | 'replaceState') {
  const { pathname, search, hash } = new URL(href, window.location.href);
  // Logging out goes to "/", which is the login page here. The office and driver pages are not in this app.
  const path = pathname === '/' ? LOGIN : inApp(pathname) ? pathname : NOT_A_STUDENT;
  window.history[how](null, '', path + search + hash);
  turnPage();
}

// Pages that send you on (logging in, finishing a step) are not something to go back to.
const go = (href: string) => open(href, 'replaceState');
/** Opens what an alert is about, if it is a page of this app. */
export function openPage(href: unknown) {
  if (typeof href !== 'string' || !href.startsWith('/')) return;
  const to = new URL(href, window.location.href);
  if (to.origin !== window.location.origin || !inApp(to.pathname)) return;
  // On the same page only the part after # is new, and the page listens for that.
  if (to.pathname === window.location.pathname) window.location.hash = to.hash;
  else go(href);
}
export const router = { push: go, replace: go, back: () => window.history.back(), forward() {}, refresh() {}, prefetch() {} };
export const useRouter = () => router;

export function usePathname() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => window.location.pathname);
}

export const openWebsite = (path = '/') => void Browser.open({ url: WEBSITE + path });

export default function Link({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  // The logo at the top of a page leads to the website's home page, which the app doesn't have.
  if (href === '/' && rest['aria-label']) return <span className={rest.className}>{children}</span>;
  const inside = inApp(new URL(href, window.location.href).pathname);
  return (
    <a
      {...rest}
      href={inside ? href : WEBSITE + href}
      onClick={(event) => {
        event.preventDefault();
        if (inside) open(href, 'pushState');
        else openWebsite(href);
      }}
    >
      {children}
    </a>
  );
}
