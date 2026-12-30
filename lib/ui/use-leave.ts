'use client';

import { useLayoutEffect, type RefObject } from 'react';

/** Chooses how a copy of the element goes away. */
type Leave = (copy: HTMLElement) => Animation[];

/**
 * Lets something move out of sight instead of vanishing. React takes the element away at once, as always,
 * so nothing waits for the animation; what moves is a lifeless copy that can't be pressed or read out.
 */
export function useLeave(ref: RefObject<HTMLElement | null>, leave: Leave) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    return () => {
      const parent = node.parentElement;
      if (!parent || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const copy = copyOf(node);
      queueMicrotask(() => {
        // Still there: React only ran its effects twice (development). No parent: the whole page has gone.
        if (node.isConnected || !parent.isConnected) return;
        parent.append(copy);
        void Promise.allSettled(leave(copy).map((animation) => animation.finished)).then(() => copy.remove());
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each element; `leave` never changes.
  }, []);
}

function copyOf(node: HTMLElement) {
  const copy = node.cloneNode(true) as HTMLElement;
  const [from, to] = [node, copy].map((root) => [root, ...root.querySelectorAll<HTMLElement>('*')]);
  const { left, top, width, height } = node.getBoundingClientRect();
  from.forEach((element, index) => {
    const twin = to[index];
    twin.removeAttribute('id');
    twin.removeAttribute('role');
    twin.style.animation = 'none';
    // A copy starts without what was typed, picked or scrolled.
    if (element instanceof HTMLSelectElement || element instanceof HTMLInputElement && element.type !== 'file') (twin as HTMLInputElement).value = element.value;
    const { scrollTop } = element;
    if (scrollTop) queueMicrotask(() => queueMicrotask(() => { twin.scrollTop = scrollTop; }));
  });
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, { position: 'fixed', inset: 'auto', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, margin: '0', pointerEvents: 'none' });
  return copy;
}
