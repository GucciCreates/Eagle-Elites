'use client';

import { plainError } from '@/lib/offline';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';
import { useLeave } from '@/lib/ui/use-leave';

/**
 * One toast for the whole app (audit U2). The student, driver and admin apps
 * all show short "it worked" / "it didn't" feedback through this, at the top
 * of the screen, with an optional Undo.
 *
 * - Student and driver apps keep a toast in their own state (`useToast`) and
 *   render <Toast> with their size and icons.
 * - The admin app wraps its pages in <ToastProvider>; any tab can then call
 *   `useToaster()` without passing callbacks around.
 */

export type ToastTone = 'ok' | 'warn' | 'error';
export type ToastMessage = { id: number; tone: ToastTone; text: string; undo?: () => void };

/** The badge carries the meaning; the bar itself stays calm and dark. */
const TONE_CLASS: Record<ToastTone, string> = {
  ok: 'bg-[#1e9b47] text-[#fff]',
  warn: 'bg-[#f4b400] text-[#101418]',
  error: 'bg-[#d43c2f] text-[#fff]',
};

const SIZE_CLASS = {
  regular: { box: 'text-[15px]', icon: 15, badge: 'h-7 w-7', undo: 'min-h-11 px-3.5 text-[15px]' },
  large: { box: 'text-base', icon: 18, badge: 'h-8 w-8', undo: 'min-h-11 px-4 text-base' },
} as const;

/** How long a toast stays: longer for errors (so they can be read) and for Undo. */
export function toastDuration(toast: Pick<ToastMessage, 'tone' | 'undo'>) {
  if (toast.undo) return 6000;
  return toast.tone === 'error' ? 7000 : 3800;
}

export function Toast({
  toast,
  onClose,
  size = 'regular',
  icons = { ok: 'check', warn: 'bell', error: 'bell' },
  motionClass = '',
  pressClass = '',
}: {
  toast: ToastMessage | null;
  onClose: () => void;
  size?: keyof typeof SIZE_CLASS;
  icons?: Record<ToastTone, IconName>;
  /** The app's own entrance animation class, e.g. `st-toast`. */
  motionClass?: string;
  /** The app's own pressed-button class, e.g. `st-press`. */
  pressClass?: string;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, toastDuration(toast));
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);

  const sizing = SIZE_CLASS[size];
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[70] flex justify-center px-3 sm:px-4">
      {toast && (
        <Bubble
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`${motionClass} pointer-events-auto flex min-h-14 w-full max-w-md items-center gap-3 rounded-2xl border border-[#fff]/10 bg-[#101418] py-1.5 pl-3.5 pr-1.5 font-medium text-[#fff] shadow-[0_18px_40px_-16px_rgba(16,20,24,0.45)] ${sizing.box}`}
        >
          <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full ${sizing.badge} ${TONE_CLASS[toast.tone]}`}>
            <Icon name={icons[toast.tone]} size={sizing.icon} strokeWidth={2.2} />
          </span>
          <span className="min-w-0 flex-1 py-1.5 leading-snug">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                onClose();
              }}
              className={`${pressClass} shrink-0 rounded-xl font-semibold text-[#ffd35c] hover:bg-[#fff]/10 focus-visible:outline-[#ffd35c] ${sizing.undo}`}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[#fff]/70 hover:bg-[#fff]/10 hover:text-[#fff] focus-visible:outline-[#ffd35c]"
          >
            <Icon name="close" size={16} />
          </button>
        </Bubble>
      )}
    </div>
  );
}

const goesUp = (copy: HTMLElement) => [copy.animate({ opacity: 0, transform: 'translateY(-10px)' }, { duration: 160, easing: 'ease-in', fill: 'forwards' })];

function Bubble(props: HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null);
  useLeave(box, goesUp);
  return <div ref={box} {...props} />;
}

/** A toast kept in component state: `say(tone, text, undo?)` shows one, replacing any before it. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const nextId = useRef(0);
  const say = useCallback((tone: ToastTone, text: string, undo?: () => void) => {
    nextId.current += 1;
    setToast({ id: nextId.current, tone, text: tone === 'error' ? plainError(text) : text, undo });
  }, []);
  const close = useCallback(() => setToast(null), []);
  return { toast, say, close };
}

type Say = ReturnType<typeof useToast>['say'];
const ToastContext = createContext<Say | null>(null);

/** Gives every child `useToaster()` and draws the toast once, above everything. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { toast, say, close } = useToast();
  return (
    <ToastContext.Provider value={say}>
      {children}
      <Toast toast={toast} onClose={close} motionClass="ee-toast" />
    </ToastContext.Provider>
  );
}

/** `say(tone, text, undo?)` from the nearest <ToastProvider>. Outside one it does nothing. */
export function useToaster(): Say {
  const say = useContext(ToastContext);
  return useMemo(() => say ?? (() => undefined), [say]);
}
