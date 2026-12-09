'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The element Tab should move to from `current`, staying inside `items`. */
export function nextInTrap<T>(items: T[], current: T | null, backwards: boolean): T | null {
  if (items.length === 0) return null;
  const first = items[0];
  const last = items[items.length - 1];
  const index = current === null ? -1 : items.indexOf(current);
  if (backwards) return index <= 0 ? last : null;
  return index === -1 || current === last ? first : null;
}

/**
 * Modal behaviour for a dialog while `active`: moves focus in (to `initialFocus`
 * or the panel), keeps Tab inside it, closes on Escape, locks page scroll, and
 * gives focus back to whatever opened it. Runs once per opening, so a parent
 * passing a new `onClose` on each render doesn't pull focus out of a field.
 */
export function useDialog(
  active: boolean,
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocus?: RefObject<HTMLElement | null>,
) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    (initialFocus?.current ?? panel.current)?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      const active = document.activeElement as HTMLElement | null;
      const inside = active !== null && panel.current.contains(active) && active !== panel.current;
      const target = nextInTrap(items, inside ? active : null, event.shiftKey);
      if (target) {
        event.preventDefault();
        target.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [active, panel, initialFocus]);
}
