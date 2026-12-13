'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import Icon from '@/components/ui/icons';
import { Glyph } from '@/components/student/ui';

const KNOB = 52;
const INSET = 5;
/** How far the knob must travel (0–1) before letting go confirms. */
const CONFIRM_AT = 0.85;

/**
 * "Swipe to confirm": a deliberate gesture for a daily yes, so a stray tap
 * in a pocket doesn't book a seat. Drag the knob to the end. For people
 * who can't drag (screen readers, keyboard, switch access) a tap asks
 * "Tap again to confirm" and a second tap within a few seconds confirms.
 */
export default function SwipeConfirm({
  label,
  busyLabel,
  busy,
  onConfirm,
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const track = useRef<HTMLButtonElement>(null);
  const grab = useRef<{ id: number; offset: number } | null>(null);
  const dragged = useRef(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [sent, setSent] = useState(false);

  // A failed confirm (busy goes back to false) puts the knob back.
  useEffect(() => {
    if (busy || !sent) return;
    const timer = window.setTimeout(() => {
      setSent(false);
      setProgress(0);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [busy, sent]);

  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  const confirm = () => {
    setSent(true);
    setArmed(false);
    setProgress(1);
    try {
      navigator.vibrate?.(30);
    } catch {
      /* not supported */
    }
    onConfirm();
  };

  /** Knob position 0–1 under the pointer, keeping the grab offset. */
  const at = (event: PointerEvent<HTMLButtonElement>, offset: number) => {
    const el = track.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const span = rect.width - KNOB - INSET * 2;
    return Math.max(0, Math.min(1, (event.clientX - rect.left - offset - INSET) / Math.max(span, 1)));
  };

  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (busy || sent) return;
    const el = track.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const knobLeft = rect.left + INSET + progress * (rect.width - KNOB - INSET * 2);
    const offset = event.clientX - knobLeft;
    dragged.current = false;
    if (offset < -8 || offset > KNOB + 8) return; // only the knob drags
    grab.current = { id: event.pointerId, offset };
    el.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const move = (event: PointerEvent<HTMLButtonElement>) => {
    if (!grab.current || grab.current.id !== event.pointerId) return;
    const next = at(event, grab.current.offset);
    if (next > 0.03) dragged.current = true;
    setProgress(next);
  };

  const up = () => {
    if (!grab.current) return;
    grab.current = null;
    setDragging(false);
    if (progress >= CONFIRM_AT) confirm();
    else setProgress(0);
  };

  const click = () => {
    if (busy || sent) return;
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (armed) confirm();
    else setArmed(true);
  };

  const done = sent || busy;
  const shown = done ? 1 : progress;
  const knobX = `calc(${INSET}px + (100% - ${KNOB + INSET * 2}px) * ${shown})`;
  const text = done ? busyLabel : armed ? 'Tap again to confirm' : label;

  return (
    <button
      ref={track}
      type="button"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={click}
      disabled={busy}
      aria-label={armed ? 'Tap again to confirm your seat' : `${label}. Tap twice to confirm.`}
      className={`st-swipe relative h-[62px] w-full touch-none select-none overflow-hidden rounded-full bg-[var(--st-gold)] text-left shadow-[0_10px_26px_rgba(232,187,64,0.18)] ${armed ? 'st-swipe-nudge' : ''}`}
      data-dragging={dragging || undefined}
    >
      <span
        aria-hidden="true"
        className="st-swipe-fill absolute inset-y-0 left-0 rounded-full bg-white/25"
        style={{ width: done ? 0 : `calc(${KNOB + INSET * 2}px + (100% - ${KNOB + INSET * 2}px) * ${shown})` }}
      />
      <span
        className="absolute inset-0 flex items-center justify-center pl-[60px] pr-3 text-[14.5px] min-[400px]:text-[15.5px] font-bold text-[#06080c]"
        style={{ opacity: done ? 1 : Math.max(0, 1 - shown * 1.6) }}
      >
        {text}
        {!done && !armed && <Icon name="arrow-right" size={18} strokeWidth={2.4} className="st-swipe-chevrons ml-2" />}
      </span>
      <span
        aria-hidden="true"
        className={`st-swipe-knob absolute top-[5px] grid h-[52px] w-[52px] place-items-center rounded-full shadow-[0_3px_10px_rgba(0,0,0,0.28)] ${
          done ? 'bg-[#06080c] text-[var(--st-gold)]' : 'bg-[#f7dc8c] text-[#06080c]'
        }`}
        style={{ left: knobX }}
      >
        {done ? <Icon name="check" size={24} strokeWidth={2.5} /> : <Glyph name="chevron" size={24} />}
      </span>
    </button>
  );
}
