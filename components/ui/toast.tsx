'use client';

import { plainError } from '@/lib/offline';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Icon, { type IconName } from '@/components/ui/icons';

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

const TONE_CLASS: Record<ToastTone, string> = {
  ok: 'bg-[#15703a] text-[#fff]',
  warn: 'bg-[#f4b400] text-[#101418]',
  error: 'bg-[#b42318] text-[#fff]',
};

const SIZE_CLASS = {
  regular: { box: 'py-3 text-[15px]', icon: 18, undo: 'min-h-10 px-3.5 text-sm' },
  large: { box: 'py-3.5 text-base', icon: 22, undo: 'min-h-11 px-4 text-base' },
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
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-3 sm:px-4">
      {toast && (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className={`${motionClass} pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl px-4 font-semibold shadow-[0_14px_34px_rgba(16,20,24,0.25)] ${sizing.box} ${TONE_CLASS[toast.tone]}`}
        >
          <Icon name={icons[toast.tone]} size={sizing.icon} className="shrink-0" />
          <span className="min-w-0 flex-1">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                onClose();
              }}
              className={`${pressClass} shrink-0 rounded-xl bg-current/15 font-bold ${sizing.undo}`}
            >
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="-mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg opacity-70 transition hover:bg-current/10 hover:opacity-100"
          >
            <span aria-hidden="true" className="text-lg leading-none">×</span>
          </button>
        </div>
      )}
    </div>
  );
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
