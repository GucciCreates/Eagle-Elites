'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { CHECK_ITEMS, faultsOf } from '@/components/driver/kit';
import { fetchShifts } from '@/components/driver/use-driver-day';
import { BRAND } from '@/lib/brand';
import { addDays } from '@/lib/date/pakistan';
import type { ScreenMode } from '@/lib/driver/daylight';
import { allOk, ridingCount, vanHeld, type VanCheck } from '@/lib/driver/trip-flow';
import { formatPkr } from '@/lib/money';
import { pushState, turnOffPush, turnOnPush, type PushState } from '@/lib/push/client';
import { useDialog } from '@/lib/ui/use-dialog';

const MODES: { mode: ScreenMode; label: string }[] = [
  { mode: 'auto', label: 'Auto' },
  { mode: 'night', label: 'Dark' },
  { mode: 'day', label: 'Sun' },
];

/** Everything that isn't driving: the van, the screen, money, leave and the office. */
export default function Drawer({ supabase, driverId, name, vehicle, today, check, waiting, online, mode, office, unreadMessages = 0, onMode, onCheck, onDefect, onFuel, onProblem, onTomorrow, onLeave, onMessages, onLogOut, onClose }: {
  supabase: SupabaseClient;
  driverId: string;
  name: string;
  /** "Coaster EE-12 · 28 seats" */
  vehicle: string | null;
  today: string;
  check: VanCheck | null;
  waiting: number;
  online: boolean;
  mode: ScreenMode;
  office: { name: string; tel: string };
  unreadMessages?: number;
  onMode: (mode: ScreenMode) => void;
  onCheck: () => void;
  onDefect: () => void;
  onFuel: () => void;
  onProblem: () => void;
  onTomorrow: () => void;
  onLeave: () => void;
  onMessages?: () => void;
  onLogOut: () => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(true, panel, onClose);
  const [spent, setSpent] = useState<number | null>(null);
  const [tomorrow, setTomorrow] = useState<string | null>(null);
  const [alertsState, setAlertsState] = useState<PushState | null>(null);
  const [alertsBusy, setAlertsBusy] = useState(false);

  useEffect(() => {
    let off = false;
    void pushState()
      .then((value) => !off && setAlertsState(value))
      .catch(() => !off && setAlertsState('unsupported'));
    return () => {
      off = true;
    };
  }, []);

  const toggleAlerts = async (on: boolean) => {
    setAlertsBusy(true);
    const next = on ? await turnOnPush(supabase, driverId) : await turnOffPush(supabase);
    setAlertsBusy(false);
    if (next !== 'error') setAlertsState(next);
  };

  useEffect(() => {
    let off = false;
    void supabase
      .from('vehicle_expenses')
      .select('amount_pkr')
      .eq('driver_id', driverId)
      .eq('expense_date', today)
      .then(({ data }) => {
        if (!off && data) setSpent(data.reduce((sum, row) => sum + Number(row.amount_pkr ?? 0), 0));
      });
    void fetchShifts(supabase, driverId, addDays(today, 1)).then(({ shifts, error }) => {
      if (off || error) return;
      const riders = shifts.reduce((sum, shift) => sum + ridingCount(shift), 0);
      setTomorrow(shifts.length ? `${shifts.length} shift${shifts.length === 1 ? '' : 's'} · ${riders} riders` : 'Not planned yet');
    });
    return () => {
      off = true;
    };
  }, [driverId, supabase, today]);

  const good = Boolean(check && allOk(check));
  const held = vanHeld(check);
  const faults = faultsOf(check);

  return (
    <div className="d-fade fixed inset-0 z-40 flex bg-black/55 backdrop-blur-[3px]">
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} className="d-drawer flex h-full w-[82%] max-w-[26rem] flex-col border-r border-[var(--d-hair)] bg-[var(--d-drawer)] outline-none">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-[max(1.5rem,env(safe-area-inset-top))]">
          <header className="px-5 pb-4">
            <div className="flex items-center gap-3.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- small, already sized brand file */}
              <img src={BRAND.logoSrc} alt={BRAND.name} width={58} height={58} className="h-[58px] w-[58px] shrink-0 rounded-full ring-1 ring-black/15" />
              <div className="min-w-0">
                <p className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]">{name}</p>
                {vehicle && <p className="mt-0.5 text-[15.5px] text-[var(--d-muted)]">{vehicle}</p>}
              </div>
            </div>
            <p role="status" className="mt-4 flex items-center gap-2 text-[15px] text-[var(--d-muted)]">
              <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${waiting || !online ? 'bg-[var(--d-gold)]' : 'bg-[var(--d-good)]'}`} />
              {waiting ? `${waiting} tap${waiting === 1 ? '' : 's'} waiting ${online ? 'to send' : 'for signal'}` : online ? 'All ticks synced · Offline ready' : 'No signal · taps are saved here'}
            </p>
            <span aria-hidden="true" className="ee-four mt-4 block h-1.5 rounded-full" />
          </header>

          <div className="px-5">
            <div className={`rounded-[18px] px-4 pb-3 pt-3.5 ${good ? 'bg-[var(--d-good-soft)]' : held ? 'bg-[var(--d-bad-soft)]' : 'bg-[var(--d-gold-soft)]'}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p id="van-check" className={`text-[17px] font-bold ${good ? 'text-[var(--d-good-text)]' : held ? 'text-[var(--d-bad-text)]' : ''}`}>Morning Van Check</p>
                <button type="button" onClick={onDefect} className="-my-1 min-h-11 text-left text-[15px] underline decoration-current/40 underline-offset-4">
                  Report mechanical issue
                </button>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <button type="button" role="switch" aria-checked={good} aria-labelledby="van-check" onClick={good || held ? onDefect : onCheck} data-on={good || undefined} className="d-switch d-press">
                  <span aria-hidden="true" />
                </button>
                <p className={`max-w-[9.5rem] text-right text-[14px] font-medium leading-snug ${good ? 'text-[var(--d-good-text)]' : held ? 'text-[var(--d-bad-text)]' : 'text-[var(--d-gold-text)]'}`}>
                  {good ? 'All OK ✓' : held ? `On hold: ${faults}` : faults ? `${check?.cleared_at ? 'Cleared' : 'Office told'}: ${faults}` : 'Tap if all OK'}
                </p>
              </div>
            </div>
            {good && (
              <ul aria-label="Checked" className="mt-1.5 flex flex-wrap gap-1.5">
                {CHECK_ITEMS.map((item) => (
                  <li key={item.key} className="rounded-full bg-[var(--d-card)] px-3 py-1 text-[13.5px] font-semibold text-[var(--d-good-text)]">{item.label}</li>
                ))}
              </ul>
            )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-b border-[var(--d-hair)] py-4">
              <p id="map-mode" className="text-[17px] font-semibold">Daylight Map Mode</p>
              <div role="group" aria-labelledby="map-mode" className="flex rounded-xl bg-[var(--d-raised)] p-1">
                {MODES.map((item) => (
                  <button key={item.mode} type="button" aria-pressed={mode === item.mode} onClick={() => onMode(item.mode)} className={`d-press flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 text-[15px] font-semibold ${mode === item.mode ? 'bg-[var(--d-pick)] text-[var(--d-ink)] shadow-sm' : 'text-[var(--d-muted)]'}`}>
                    {item.label}
                    {item.mode === 'day' && <Icon name="sun" size={16} />}
                  </button>
                ))}
              </div>
            </div>
            {alertsState && alertsState !== 'not-set-up' && (
              <div className="py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p id="driver-alerts" className="text-[17px] font-semibold">Phone Alerts</p>
                    <p className="text-[14.5px] text-[var(--d-muted)]">Free leave &amp; shift notifications</p>
                  </div>
                  {(alertsState === 'on' || alertsState === 'off') && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={alertsState === 'on'}
                      aria-labelledby="driver-alerts"
                      disabled={alertsBusy}
                      onClick={() => void toggleAlerts(alertsState !== 'on')}
                      data-on={alertsState === 'on' || undefined}
                      className="d-switch d-press disabled:opacity-60"
                    >
                      <span aria-hidden="true" />
                    </button>
                  )}
                </div>
                {alertsState === 'needs-install' && (
                  <p className="mt-2 text-[14px] text-[var(--d-muted)]">On iPhone: tap Share → “Add to Home Screen”, then open Eagles Elite from there.</p>
                )}
                {alertsState === 'blocked' && (
                  <p className="mt-2 text-[14px] text-[var(--d-bad-text)]">Alerts are blocked in browser settings. Enable notifications for Eagles Elite.</p>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-[var(--d-hair)] border-t border-[var(--d-hair)] px-5">
            {onMessages && (
              <Line
                icon="bell"
                tone="river"
                title="Messages"
                sub={unreadMessages > 0 ? `${unreadMessages} unread` : 'Leave & shift notices'}
                onClick={onMessages}
              />
            )}
            <Line icon="fuel" tone="sun" title="Log Fuel / Repair" sub={spent === null ? undefined : spent ? `Today: ${formatPkr(spent)}` : 'Nothing today'} onClick={onFuel} />
            <Line icon="alert" tone="bad" title="Report Delay / Problem" sub="Traffic · Breakdown · SOS" bad onClick={onProblem} />
            <Line icon="calendar" tone="river" title="Tomorrow’s Shifts" sub={tomorrow ?? undefined} onClick={onTomorrow} />
            <Line icon="clock" tone="earth" title="Request Leave" onClick={onLeave} />
          </div>
          <div className="px-5 pb-5 pt-3">
            <a href={office.tel} className="d-press flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl border border-[var(--d-line)] bg-[var(--d-card)] px-4 text-[17px] font-bold">
              <Icon name="phone" size={20} className="shrink-0" />
              <span>Call Dispatcher <span className="text-[14.5px] font-normal text-[var(--d-muted)]">{office.name}</span></span>
            </a>
          </div>
        </div>
        <div className="border-t border-[var(--d-hair)] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5">
          <button type="button" onClick={onLogOut} className="d-press flex min-h-14 w-full items-center gap-3.5 text-left text-[17px] font-medium text-[var(--d-muted)]">
            <Icon name="logout" size={21} /> Log out
          </button>
        </div>
      </div>
      <button type="button" aria-label="Close menu" onClick={onClose} className="h-full flex-1 cursor-default" />
    </div>
  );
}

const TILE = {
  river: 'bg-[var(--p-river-soft)] text-[var(--p-river)]',
  sun: 'bg-[var(--p-sun-soft)] text-[var(--p-sun-ink)]',
  earth: 'bg-[var(--p-earth-soft)] text-[var(--p-earth)]',
  bad: 'bg-[var(--d-bad-soft)] text-[var(--d-bad-text)]',
} as const;

function Line({ icon, tone, title, sub, bad = false, onClick }: { icon: IconName; tone: keyof typeof TILE; title: string; sub?: string; bad?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="d-press flex min-h-[68px] w-full items-center gap-3.5 py-2 text-left">
      <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-[13px] ${TILE[tone]}`}>
        <Icon name={icon} size={21} />
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="text-[17px] font-bold">{title}</span>
        {sub && <span className={`text-[14.5px] ${bad ? 'text-[var(--d-bad-text)]' : 'text-[var(--d-muted)]'}`}>{sub}</span>}
      </span>
      <Icon name="arrow-right" size={18} className="shrink-0 text-[var(--d-muted)]" />
    </button>
  );
}
