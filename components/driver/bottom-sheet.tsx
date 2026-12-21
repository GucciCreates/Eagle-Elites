'use client';

import { useRef, type PointerEvent, type ReactNode } from 'react';

/** The half-open sheet, in pixels of a screen this tall. `.d-panel` in globals.css says the same. */
export const halfHeight = (screen: number) => Math.round(Math.max(screen * 0.58, 384));
const FULL = 0.85;

/**
 * The sheet over the map, at two heights: the stop the van is at, or the whole
 * shift. Pull its top edge, or tap the handle.
 */
export default function BottomSheet({ full, onFull, header, footer, children, label, about }: { full: boolean; onFull: (full: boolean) => void; header: ReactNode; footer?: ReactNode; children: ReactNode; label: string; /** What the list shows: a new stop starts at its top. */ about: string }) {
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; height: number; moved: boolean; at: number } | null>(null);

  const begin = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag.current = { y: event.clientY, height: panel.current!.offsetHeight, moved: false, at: event.timeStamp };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) return;
    const dy = event.clientY - from.y;
    if (!from.moved) {
      if (Math.abs(dy) < 6) return;
      // Only now: a plain tap has to reach the buttons in the header.
      event.currentTarget.setPointerCapture(event.pointerId);
      from.moved = true;
      panel.current!.dataset.drag = '';
    }
    const screen = window.innerHeight;
    const maxFull = Math.min(screen * FULL, screen - 92);
    panel.current!.style.height = `${Math.min(maxFull, Math.max(halfHeight(screen) - 40, from.height - dy))}px`;
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    drag.current = null;
    if (!from?.moved) return;
    const dy = event.clientY - from.y;
    const fast = Math.abs(dy) / Math.max(1, event.timeStamp - from.at) > 0.4;
    const middle = (halfHeight(window.innerHeight) + window.innerHeight * FULL) / 2;
    const next = fast ? dy < 0 : panel.current!.offsetHeight > middle;
    delete panel.current!.dataset.drag;
    panel.current!.style.height = '';
    if (next !== full) onFull(next);
  };

  return (
    <section ref={panel} aria-label={label} data-full={full || undefined} className="d-panel absolute inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-xl flex-col rounded-t-[28px] bg-[var(--d-card)]">
      <div className="shrink-0 touch-none" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <button type="button" aria-expanded={full} aria-label={full ? 'Show only this stop' : 'Show the whole shift'} onClick={() => onFull(!full)} className="relative z-10 grid h-7 w-full place-items-center">
          <span aria-hidden="true" className="h-[5px] w-14 rounded-full bg-[var(--d-handle)]" />
        </button>
        {header}
      </div>
      <div key={about} className="ee-no-bar min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {footer && <div className="shrink-0 border-t border-[var(--d-hair)] px-5 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-2.5">{footer}</div>}
    </section>
  );
}
