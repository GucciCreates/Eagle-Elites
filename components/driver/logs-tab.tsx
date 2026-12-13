'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import Icon, { type IconName } from '@/components/ui/icons';
import { CHECK_ITEMS, Label, StatusPill } from '@/components/driver/kit';
import { fetchShifts } from '@/components/driver/use-driver-day';
import { paddedTime } from '@/lib/dashboard/student';
import { addDays } from '@/lib/date/pakistan';
import { activeShift, allOk, ridingCount, type Shift, type ShiftRider, type VanCheck } from '@/lib/driver/trip-flow';
import { formatPkr } from '@/lib/money';

/** Tab 3: fix a wrong tick, add a walk-on, and everything about the van. */
export default function LogsTab({
  supabase,
  driverId,
  today,
  shifts,
  check,
  vehicle,
  waiting,
  online,
  syncedAt,
  office,
  expensesKey,
  onSwitch,
  onRemoveWalkOn,
  onWalkOn,
  onFuel,
  onTomorrow,
  onLeave,
  onDefect,
  onLogOut,
}: {
  supabase: SupabaseClient;
  driverId: string;
  today: string;
  shifts: Shift[];
  check: VanCheck | null;
  vehicle: string | null;
  waiting: number;
  online: boolean;
  syncedAt: number | null;
  office: { name: string; tel: string };
  /** Changes when a new expense is saved, to add it up again. */
  expensesKey: number;
  onSwitch: (shift: Shift, rider: ShiftRider, status: 'boarded' | 'missed') => void;
  onRemoveWalkOn: (shift: Shift, rider: ShiftRider) => void;
  onWalkOn: (shift: Shift) => void;
  onFuel: () => void;
  onTomorrow: () => void;
  onLeave: () => void;
  onDefect: () => void;
  onLogOut: () => void;
}) {
  const begun = shifts.filter((shift) => shift.startedAt || shift.riders.some((rider) => rider.status === 'boarded' || rider.status === 'missed'));
  const [picked, setPicked] = useState<string | null>(null);
  const shift = begun.find((item) => item.id === picked) ?? activeShift(shifts) ?? begun[begun.length - 1] ?? null;
  const [spent, setSpent] = useState<number | null>(null);
  const [tomorrow, setTomorrow] = useState<string | null>(null);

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
    return () => {
      off = true;
    };
  }, [driverId, expensesKey, supabase, today]);
  useEffect(() => {
    let off = false;
    void fetchShifts(supabase, driverId, addDays(today, 1)).then(({ shifts: list, error }) => {
      if (off || error) return;
      const riders = list.reduce((sum, item) => sum + ridingCount(item), 0);
      setTomorrow(list.length ? `${list.length} shifts · ${riders} riders` : 'Not planned yet');
    });
    return () => {
      off = true;
    };
  }, [driverId, supabase, today]);

  const marked = shift ? shift.riders.filter((rider) => rider.status === 'boarded' || rider.status === 'missed' || rider.status === 'told') : [];
  // Mistakes to fix are almost always a wrong "not here": those come first.
  const list = [...marked].sort((a, b) => Number(a.status === 'boarded') - Number(b.status === 'boarded') || Number(b.walkOn) - Number(a.walkOn));
  const placeOf = (rider: ShiftRider) => {
    const key = shift?.leg === 'evening' ? rider.campusKey : rider.stopKey;
    return shift?.places.find((place) => place.key === key)?.name ?? null;
  };

  return (
    <div className="d-rise flex flex-1 flex-col gap-7">
      <section aria-labelledby="past-title">
        <Label id="past-title">Fix today’s ticks{shift?.startsAt ? ` (${paddedTime(shift.startsAt)} shift)` : ''}</Label>
        {begun.length > 1 && (
          <div role="group" aria-label="Which shift" className="mb-3 flex flex-wrap gap-2">
            {begun.map((item) => (
              <button key={item.id} type="button" aria-pressed={item.id === shift?.id} onClick={() => setPicked(item.id)} className={`d-press d-edge min-h-12 rounded-xl border-2 px-3.5 text-[15px] font-bold ${item.id === shift?.id ? 'border-[var(--d-gold)] bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]' : 'border-[var(--d-line)]'}`}>
                {item.startsAt ? paddedTime(item.startsAt) : item.name}
              </button>
            ))}
          </div>
        )}
        <div className="d-card rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] px-3.5">
          {list.length === 0 ? (
            <p className="py-6 text-center text-[16px] text-[var(--d-muted)]">Students you tick show here, so you can change a mistake.</p>
          ) : (
            <ul className="divide-y-2 divide-[var(--d-line)]/70">
              {list.map((rider) => (
                <li key={rider.id} className="flex items-center gap-3 py-3">
                  <Icon name={rider.walkOn ? 'walk' : rider.status === 'boarded' ? 'check-circle' : 'minus-circle'} size={24} className="shrink-0 text-[var(--d-muted)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold leading-tight [overflow-wrap:anywhere]">{rider.name}</p>
                    {placeOf(rider) && <p className="mt-0.5 text-[14.5px] leading-snug text-[var(--d-muted)]">{placeOf(rider)}</p>}
                    <p className="mt-1.5">
                      <StatusPill tone={rider.status === 'boarded' ? 'good' : 'bad'} className="!min-h-6 !text-[13.5px]">
                        {rider.walkOn ? 'Walk-on boarded' : rider.status === 'boarded' ? 'Boarded' : rider.status === 'told' ? 'Told you' : 'Marked absent'}
                      </StatusPill>
                    </p>
                  </div>
                  {shift && (
                    <button
                      type="button"
                      aria-label={rider.walkOn ? `Remove ${rider.name}` : `Switch ${rider.name} to ${rider.status === 'boarded' ? 'absent' : 'boarded'}`}
                      onClick={() => (rider.walkOn ? onRemoveWalkOn(shift, rider) : onSwitch(shift, rider, rider.status === 'boarded' ? 'missed' : 'boarded'))}
                      className={`d-press d-edge flex min-h-[50px] shrink-0 items-center gap-1.5 rounded-xl border-2 px-3 text-[15px] font-bold ${rider.status === 'boarded' ? 'border-[var(--d-line)]' : 'border-[var(--d-gold)] bg-[var(--d-gold-soft)] text-[var(--d-gold-text)]'}`}
                    >
                      {rider.walkOn ? 'Remove' : rider.status === 'boarded' ? 'To absent' : 'To boarded'} <Icon name="undo" size={17} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {shift?.source === 'run' && (
            <button type="button" onClick={() => onWalkOn(shift)} className="d-press d-edge mb-3.5 mt-1 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[var(--d-gold)] bg-[var(--d-gold-soft)] px-3 text-[17px] font-bold text-[var(--d-gold-text)]">
              <Icon name="plus" size={20} /> Add walk-on by name
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="quick-title">
        <Label id="quick-title">Quick van actions</Label>
        <div className="grid grid-cols-2 gap-3">
          <Tile icon="fuel" tone="text-[var(--d-good-text)]" title="Log fuel / repair" sub={spent ? `Today: ${formatPkr(spent)} logged` : 'Nothing logged today'} onClick={onFuel} />
          <Tile icon="phone" tone="text-[var(--d-call-text)]" title="Call office" sub={office.name} href={office.tel} />
          <Tile icon="calendar" tone="text-[var(--d-gold-text)]" title="Tomorrow’s shifts" sub={tomorrow ?? 'See the plan'} onClick={onTomorrow} />
          <Tile icon="clock" tone="text-[var(--d-bad-text)]" title="Request leave" sub="Ask for a day off" onClick={onLeave} />
        </div>
      </section>

      <section aria-labelledby="health-title">
        <Label id="health-title">Van health & sync</Label>
        <div className="d-card grid gap-3 rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] p-3.5">
          <div className="flex items-center gap-3">
            <p className={`flex min-w-0 flex-1 items-center gap-2 text-[16px] font-bold leading-snug ${check && allOk(check) ? 'text-[var(--d-good-text)]' : 'text-[var(--d-gold-text)]'}`}>
              <Icon name="clipboard" size={22} className="shrink-0" />
              <span>
                {vehicle ? `${vehicle} · ` : ''}
                {!check ? 'Not checked yet' : allOk(check) ? 'Check OK' : `Fault: ${CHECK_ITEMS.filter((item) => !check[item.key]).map((item) => item.label).join(', ')}`}
              </span>
            </p>
            <button type="button" onClick={onDefect} className="d-press d-edge min-h-[50px] shrink-0 rounded-xl border-2 border-[var(--d-bad-line)]/70 bg-[var(--d-bad-soft)] px-3 text-[15px] font-bold text-[var(--d-bad-text)]">
              Report issue
            </button>
          </div>
          <p role="status" className="flex min-h-12 items-center gap-2.5 rounded-xl bg-[var(--d-raised)] px-3.5 text-[15.5px] font-semibold">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${waiting ? 'bg-[var(--d-gold)]' : 'bg-[var(--d-good)]'}`} />
            <span className="min-w-0 flex-1">{waiting ? `${waiting} tap${waiting === 1 ? '' : 's'} waiting ${online ? 'to send' : 'for signal'}` : 'All ticks sent'}</span>
            {syncedAt && !waiting && <span className="ee-mono shrink-0 text-[14px] font-normal text-[var(--d-muted)]">{new Date(syncedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' })}</span>}
          </p>
        </div>
      </section>

      <button type="button" onClick={onLogOut} className="d-press mx-auto flex min-h-12 items-center gap-2 px-5 text-[16px] font-semibold text-[var(--d-muted)]">
        <Icon name="logout" size={19} /> Log out
      </button>
    </div>
  );
}

function Tile({ icon, tone, title, sub, onClick, href }: { icon: IconName; tone: string; title: string; sub: string; onClick?: () => void; href?: string }) {
  const look = 'd-press d-card flex min-h-[118px] flex-col items-start rounded-2xl border-2 border-[var(--d-line)] bg-[var(--d-card)] p-3.5 text-left';
  const body = (
    <>
      <Icon name={icon} size={30} className={tone} />
      <span className="mt-2.5 text-[17px] font-bold leading-tight">{title}</span>
      <span className="mt-1 text-[14.5px] leading-snug text-[var(--d-muted)]">{sub}</span>
    </>
  );
  return href ? (
    <a href={href} className={look}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={look}>
      {body}
    </button>
  );
}
