'use client';

import { useEffect, useRef, type RefObject } from 'react';

/** Pulled this far, or thrown this fast (pixels in a millisecond), it closes. */
const FAR = 110;
const FAST = 0.5;

/** A panel at the bottom of a phone follows the finger down, and closes or springs back when let go. */
export function useDragDown(panel: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const node = panel.current;
    if (!node || matchMedia('(min-width: 640px)').matches) return;
    let start: { x: number; y: number } | null = null;
    let pulling = false;
    let pulled = 0;
    let last = { y: 0, at: 0, speed: 0 };

    const down = (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0];
      // Further down in a long panel, the finger scrolls it. A list or a text box has its own touches.
      const own = event.touches.length > 1 || node.scrollTop > 0 || (event.target as Element).closest('input, select, textarea');
      start = own ? null : { x, y };
      pulling = false;
    };
    const move = (event: TouchEvent) => {
      if (!start) return;
      const { clientX: x, clientY: y } = event.touches[0];
      if (!pulling) {
        const [across, along] = [Math.abs(x - start.x), y - start.y];
        if (across < 6 && Math.abs(along) < 6) return;
        if (along <= across || !event.cancelable) return void (start = null);
        pulling = true;
        start = { x, y };
        last = { y, at: event.timeStamp, speed: 0 };
        node.style.animation = 'none';
        node.style.transition = 'none';
      }
      event.preventDefault();
      const time = event.timeStamp - last.at;
      if (time > 0) last = { y, at: event.timeStamp, speed: (y - last.y) / time };
      pulled = Math.max(0, y - start.y);
      node.style.transform = `translateY(${pulled}px)`;
    };
    const up = (event: TouchEvent) => {
      if (!start || !pulling) return;
      const thrown = last.speed > FAST && event.timeStamp - last.at < 80;
      start = null;
      if (event.type === 'touchend' && (pulled > FAR || (thrown && pulled > 20))) return close.current();
      node.style.transition = 'transform 260ms cubic-bezier(0.2, 0.9, 0.3, 1)';
      node.style.transform = '';
    };
    node.addEventListener('touchstart', down, { passive: true });
    node.addEventListener('touchmove', move, { passive: false });
    node.addEventListener('touchend', up);
    node.addEventListener('touchcancel', up);
    return () => {
      node.removeEventListener('touchstart', down);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('touchend', up);
      node.removeEventListener('touchcancel', up);
    };
  }, [panel]);
}
