import { NAV_START } from '@/lib/ui/nav-progress';

/** Tells the golden bar at the top (components/ui/route-progress.tsx) that a page change has begun. */
export function onRouterTransitionStart(url: string) {
  window.dispatchEvent(new CustomEvent(NAV_START, { detail: url }));
}
